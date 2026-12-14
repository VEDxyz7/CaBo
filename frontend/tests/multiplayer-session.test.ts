import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { multiplayerFixture, gameFixture, handle, playerAddress } from "./helpers/multiplayer";
import { multiplayerChoices } from "@/game/adapters/multiplayer-actions";
import { LIVE_MIN_GAS_LIMITS } from "@/game/adapters/live";
import type { Selection } from "@/game/types";
import { projectLiveGame } from "@/game/adapters/live-view";
beforeEach(() => localStorage.clear()); afterEach(() => localStorage.clear());
const own: Selection = { seat: 0, slot: 0, instanceId: "1" };
const opponent: Selection = { seat: 1, slot: 0, instanceId: "5" };
describe("non-wagering multiplayer lifecycle through the real ethers adapter (scripted RPC)", () => {
  it.each([2, 3, 4])("creates, joins, deals, plays, calls CABO and verifies final chunks for %i players", async count => {
    const f = multiplayerFixture(count, "LOBBY");
    f.game = { ...f.game, seats: [] };
    f.steps.push({ method: "createGame", args: [[BigInt(count), 0n, 2n]], next: { ...f.game } });
    expect(await f.session.create(count)).toBe(1n);
    f.steps.push({ method: "joinGame", args: [1n], next: gameFixture(count, "LOBBY") });
    expect(await f.session.act("join")).toBe(true);
    f.steps.push({ method: "startGame", next: gameFixture(count, "DEALING") });
    for (let seat = 0; seat < count; seat++) {
      f.steps.push({ method: "dealBatch", next: gameFixture(count, "PENDING_DISCLOSURE") });
      f.steps.push({ method: "resolveDisclosure", next: gameFixture(count, seat === count - 1 ? "STARTER_PENDING" : "DEALING") });
    }
    f.steps.push({ method: "resolveStarter", next: gameFixture(count, "INITIAL_PEEK") });
    expect(await f.session.act("start"), JSON.stringify({ pending: f.session.hasPendingTransaction(), choices: multiplayerChoices(f.session.getSnapshot().game!, f.wallet.address), remaining: f.steps.map(s => s.method), sent: f.transactions.map(t => t.method), state: f.session.getSnapshot().error })).toBe(true);
    expect(f.session.getSnapshot().game?.phase).toBe("INITIAL_PEEK");
    f.steps.push({ method: "markReady", next: gameFixture(count) });
    expect(await f.session.act("ready")).toBe(true);
    f.steps.push({ method: "drawCard", next: gameFixture(count, "PENDING_DISCLOSURE") }, { method: "resolveDisclosure", next: { ...gameFixture(count, "AWAITING_DECISION"), drawnCard: { slot: 255, handle: handle(90), occupied: true, instanceId: 90n } } });
    expect(await f.session.act("draw")).toBe(true);
    expect(await f.session.viewAuthorized()).toBe(true);
    expect(projectLiveGame(f.session.getSnapshot().game!, f.wallet.address, f.session.getSnapshot().privateCards, true).drawn?.visibility).toBe("private");
    f.steps.push({ method: "replaceCard", args: [1n, 0n, 1n], next: gameFixture(count, "PENDING_DISCLOSURE") }, { method: "resolveDisclosure", next: { ...gameFixture(count, "NORMAL_SNAP"), deadline: 999n } });
    expect(await f.session.act("replace", [own])).toBe(true);
    f.steps.push({ method: "resolveTimeout", next: gameFixture(count, "CABO_DECISION") });
    await f.session.automaticTimeout();
    f.steps.push({ method: "callCabo", next: { ...gameFixture(count), caboCalled: true, activeSeat: 1, finalTurnsRemaining: count - 1 } });
    expect(await f.session.act("cabo")).toBe(true);
    // Other players' final turns arrive from separate clients; the fixture supplies their confirmed final window.
    f.game = { ...gameFixture(count, "FINAL_SNAP"), deadline: 999n, caboCalled: true };
    await f.session.refresh(1n);
    f.steps.push({ method: "resolveTimeout", next: gameFixture(count, "FINAL_REVEAL") });
    const chunks = Math.ceil(count * 4 / 8);
    for (let chunk = 0; chunk < chunks; chunk++) {
      const final = chunk === chunks - 1;
      f.steps.push({ method: "resolveFinalRevealChunk", next: { ...gameFixture(count, final ? "FINISHED" : "FINAL_REVEAL"), revealProgress: { verified: chunk + 1, total: chunks, finalized: final }, ...(final ? { results: [{ seat: 0, score: -1, rank: 1, winner: true }, { seat: 1, score: -1, rank: 1, winner: true }] } : {}) } });
    }
    expect(await f.session.act("timeout")).toBe(true);
    expect(f.session.getSnapshot().game?.phase).toBe("FINISHED");
    expect(f.session.getSnapshot().game?.revealProgress?.verified).toBe(chunks);
    expect(f.transactions.some(tx => /Funding|Payout|approve|wrap|mint/.test(tx.method))).toBe(false);
    expect(f.transactions.find(tx => tx.method === "drawCard")?.gasLimit).toBeGreaterThanOrEqual(LIVE_MIN_GAS_LIMITS.drawCard);
    expect(f.steps).toEqual([]);
    f.session.dispose();
  });
  it.each([7, 8, 9, 10, 11, 12])("uses power %i with exact occupied-instance targets", async power => {
    const f = multiplayerFixture(4, "CARD_POWER"); f.game.currentPower = power; await f.session.refresh(1n);
    if (power === 7 || power === 8) {
      f.steps.push({ method: "peekOwnCard", args: [1n, 0n, 1n], next: gameFixture(4, "NORMAL_SNAP") });
      expect(await f.session.act("peek-own", [own])).toBe(true);
    } else if (power === 9 || power === 10) {
      f.steps.push({ method: "peekOpponentCard", args: [1n, 1n, 0n, 5n], next: gameFixture(4, "NORMAL_SNAP") });
      expect(await f.session.act("peek-opponent", [opponent])).toBe(true);
    } else if (power === 11) {
      f.steps.push({ method: "blindSwap", args: [1n, 0n, 0n, 1n, 1n, 0n, 5n], next: gameFixture(4, "NORMAL_SNAP") });
      expect(await f.session.act("blind-swap", [own, opponent])).toBe(true);
    } else {
      f.steps.push({ method: "queenPeek", next: { ...f.game, liveContext: { viewer: playerAddress(0), queenPairReady: true, authorizations: [{ handle: handle(1), instanceId: "1" }, { handle: handle(5), instanceId: "5" }] } } });
      expect(await f.session.act("queen-peek", [own, opponent])).toBe(true);
      expect(await f.session.viewAuthorized()).toBe(true);
      f.steps.push({ method: "queenSwap", args: [1n], next: gameFixture(4, "NORMAL_SNAP") });
      expect(await f.session.act("queen-swap"), JSON.stringify({ pending: f.session.hasPendingTransaction(), choices: multiplayerChoices(f.session.getSnapshot().game!, f.wallet.address), remaining: f.steps.map(s => s.method), sent: f.transactions.map(t => t.method), state: f.session.getSnapshot().error })).toBe(true);
    }
    expect(f.steps).toHaveLength(0); f.session.dispose();
  });
  it("supports own/opponent snaps, validation, penalties and post-validation transfer", async () => {
    const f = multiplayerFixture(3, "NORMAL_SNAP"); await f.session.refresh(1n);
    f.steps.push({ method: "snap", args: [1n, 0n, 0n, 1n, 1n], next: gameFixture(3, "SNAP_VALIDATION") }, { method: "resolveDisclosure", next: gameFixture(3, "PENDING_DISCLOSURE") }, { method: "resolveDisclosure", next: { ...gameFixture(3, "NORMAL_SNAP"), discardVersion: 2n } });
    expect(await f.session.act("snap", [own])).toBe(true);
    f.steps.push({ method: "snap", args: [1n, 1n, 0n, 5n, 2n], next: gameFixture(3, "SNAP_VALIDATION") }, { method: "resolveDisclosure", next: { ...gameFixture(3, "AWAITING_SNAP_TRANSFER"), liveContext: { viewer: playerAddress(0), queenPairReady: false, authorizations: [], transferSeat: 0 } } });
    expect(await f.session.act("snap", [opponent])).toBe(true);
    f.steps.push({ method: "transferSnappedCard", args: [1n, 0n, 1n], next: gameFixture(3, "NORMAL_SNAP") });
    expect(await f.session.act("transfer", [own])).toBe(true); f.session.dispose();
  });
  it("handles discard, skip, continue and pending-FHE recovery after refresh", async () => {
    const f = multiplayerFixture(2, "AWAITING_DECISION"); await f.session.refresh(1n);
    f.steps.push({ method: "discardCard", next: gameFixture(2, "PENDING_DISCLOSURE") }, { method: "resolveDisclosure", next: { ...gameFixture(2, "CARD_POWER"), currentPower: 12 } });
    expect(await f.session.act("discard")).toBe(true);
    f.steps.push({ method: "skipPower", next: gameFixture(2, "NORMAL_SNAP") }); expect(await f.session.act("skip")).toBe(true);
    f.game = gameFixture(2, "CABO_DECISION"); await f.session.refresh(1n);
    f.steps.push({ method: "continueAfterSnapWindow", next: gameFixture(2) }); expect(await f.session.act("continue")).toBe(true);
    f.game = { ...gameFixture(2, "PENDING_DISCLOSURE"), pendingResolution: { kind: 7, requestId: 1n } }; await f.session.refresh(1n);
    f.steps.push({ method: "resolveDisclosure", next: gameFixture(2, "NORMAL_SNAP") }); expect(await f.session.act("resume")).toBe(true); f.session.dispose();
  });
});
describe("multiplayer safety and recovery", () => {
  it("refuses every write when deployment compatibility fails", async () => {
    const f = multiplayerFixture(); f.verify.mockResolvedValue({ enabled: false, reason: "funded", blockNumber: 1 });
    expect(await f.session.create(4)).toBeNull(); await f.session.refresh(1n);
    expect(await f.session.act("draw")).toBe(false); expect(f.signer.sendTransaction).not.toHaveBeenCalled(); f.session.dispose();
  });
  it("rejects stale card instances, discard versions, foreign powers and same-player pairs", async () => {
    const f = multiplayerFixture(4, "NORMAL_SNAP"); await f.session.refresh(1n); f.game.discardVersion = 2n;
    expect(await f.session.act("snap", [own])).toBe(false);
    expect(await f.session.act("snap", [{ ...own, instanceId: "999" }])).toBe(false);
    f.game = { ...gameFixture(4, "CARD_POWER"), currentPower: 11 }; await f.session.refresh(1n);
    expect(await f.session.act("blind-swap", [own, { seat: 0, slot: 1, instanceId: "2" }])).toBe(false);
    f.game.activeSeat = 1; await f.session.refresh(1n); expect(await f.session.act("skip")).toBe(false);
    expect(f.signer.sendTransaction).not.toHaveBeenCalled(); f.session.dispose();
  });
  it("prevents duplicates while a wallet request is pending, and renders rejected transactions", async () => {
    const f = multiplayerFixture(); await f.session.refresh(1n);
    let reject!: (error: unknown) => void;
    f.signer.sendTransaction.mockImplementationOnce(() => new Promise((_resolve, fail) => { reject = fail; }));
    const running = f.session.act("draw"); await vi.waitFor(() => expect(f.session.getSnapshot().stage).toBe("wallet"));
    expect(await f.session.act("draw")).toBe(false); reject({ code: 4001 });
    expect(await running).toBe(false); expect(f.session.getSnapshot().stage).toBe("rejected"); expect(f.signer.sendTransaction).toHaveBeenCalledOnce(); f.session.dispose();
  });
  it("does not repeat automatic timeout submissions for a rejected deadline", async () => {
    const f = multiplayerFixture(4, "NORMAL_SNAP"); f.game.deadline = 999n; await f.session.check(); await f.session.refresh(1n);
    f.signer.sendTransaction.mockRejectedValue({ code: 4001 });
    await f.session.automaticTimeout(); await f.session.automaticTimeout();
    expect(f.signer.sendTransaction).toHaveBeenCalledOnce(); f.session.dispose();
  });
  it("denies private unknown cards and drops private results on phase changes/disposal", async () => {
    const f = multiplayerFixture(4, "INITIAL_PEEK"); f.game.liveContext!.authorizations = [{ handle: handle(3), instanceId: "3" }];
    await f.session.refresh(1n); expect(await f.session.viewAuthorized()).toBe(true);
    expect([...f.session.getSnapshot().privateCards.keys()]).toEqual([handle(3)]);
    f.game = gameFixture(4, "NORMAL_SNAP"); await f.session.refresh(1n); expect(f.session.getSnapshot().privateCards.size).toBe(0);
    f.session.dispose(); expect(await f.session.viewAuthorized()).toBe(false);
  });
  it("recovers a submitted receipt without resending it", async () => {
    const f = multiplayerFixture(); await f.session.refresh(1n);
    const key = `cabo-pending:11155111:${(await import("@/lib/web3/config")).SEPOLIA_DEPLOYMENT.gameAddress}:${f.wallet.address}`;
    localStorage.setItem(key, JSON.stringify({ hash: `0x${"ab".repeat(32)}`, gameId: "1" }));
    expect(await f.session.act("draw")).toBe(false); await f.session.recoverTransaction();
    expect(f.provider.waitForTransaction).toHaveBeenCalledOnce(); expect(f.signer.sendTransaction).not.toHaveBeenCalled(); expect(f.session.hasPendingTransaction()).toBe(false); f.session.dispose();
  });
  it("rechecks deployment compatibility before follow-up proof transactions", async () => {
    const f = multiplayerFixture(); await f.session.refresh(1n);
    f.steps.push({ method: "drawCard", next: { ...gameFixture(4, "PENDING_DISCLOSURE"), pendingResolution: { kind: 7, requestId: 1n } } });
    vi.mocked(f.fhe.publicDecrypt).mockImplementationOnce(async () => {
      f.verify.mockResolvedValue({ enabled: false, reason: "Deployment changed", blockNumber: 1 });
      return { abiEncodedClearValues: "0x01", decryptionProof: "0x02" };
    });
    expect(await f.session.act("draw")).toBe(false);
    expect(f.transactions.map(tx => tx.method)).toEqual(["drawCard"]);
    expect(f.session.getSnapshot().game?.phase).toBe("PENDING_DISCLOSURE"); f.session.dispose();
  });
  it("reconciles another client's timeout without resubmitting the expired phase", async () => {
    const f = multiplayerFixture(4, "NORMAL_SNAP"); f.game.deadline = 999n;
    await f.session.check(); await f.session.refresh(1n);
    f.signer.sendTransaction.mockImplementationOnce(async () => {
      f.game = gameFixture(4, "CABO_DECISION");
      throw new Error("WrongPhase after another client's timeout");
    });
    await f.session.automaticTimeout(); await f.session.automaticTimeout();
    expect(f.signer.sendTransaction).toHaveBeenCalledOnce();
    expect(f.session.getSnapshot().game?.phase).toBe("CABO_DECISION"); f.session.dispose();
  });
  it("retains pending chain state after a relayer failure and resumes only its proof", async () => {
    const f = multiplayerFixture(); await f.session.refresh(1n);
    f.steps.push({ method: "drawCard", next: { ...gameFixture(4, "PENDING_DISCLOSURE"), pendingResolution: { kind: 7, requestId: 1n } } });
    vi.mocked(f.fhe.publicDecrypt).mockRejectedValueOnce(new Error("Synthetic relayer failure"));
    expect(await f.session.act("draw")).toBe(false);
    f.steps.push({ method: "resolveDisclosure", next: gameFixture(4, "AWAITING_DECISION") });
    expect(await f.session.act("resume")).toBe(true);
    expect(f.transactions.map(tx => tx.method)).toEqual(["drawCard", "resolveDisclosure"]); f.session.dispose();
  });
  it("never offers action controls to a nonactive player except valid snap/timeout paths", () => {
    expect(multiplayerChoices({ ...gameFixture(), activeSeat: 1 }, gameFixture().seats[0].wallet)).toEqual([]);
  });
});
