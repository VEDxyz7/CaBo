import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MultiplayerSession, type SessionDependencies } from "@/game/live/session";
import { gameFixture, multiplayerFixture } from "./helpers/multiplayer";
import { mockTokenSettlement, multiplayerChoices } from "@/game/adapters/multiplayer-actions";
import type { TokenOperationOptions } from "@/lib/web3/token";
import type { Phase } from "@/game/types";
import { demoTokenConfiguration } from "@/lib/web3/multiplayer-policy";
beforeEach(() => localStorage.clear()); afterEach(() => localStorage.clear());
function fixture(count = 4) {
  const f = multiplayerFixture(count, "LOBBY"); f.session.dispose();
  let approved = false;
  async function transaction(options: TokenOperationOptions | undefined) {
    await options?.beforeTransaction?.(); options?.onTransactionState?.({ stage: "wallet" });
    options?.onTransactionState?.({ stage: "submitted", hash: `0x${"12".repeat(32)}` });
    options?.onTransactionState?.({ stage: "confirmed", hash: `0x${"12".repeat(32)}` });
  }
  const tokenOperations: NonNullable<SessionDependencies["tokenOperations"]> = {
    acquire: vi.fn(async (_wallet, _config, _amount, options) => { await transaction(options); return { amount: 5000000n, mintTransactionHash: "mint", approvalTransactionHash: "approve", wrapTransactionHash: "wrap" }; }),
    approve: vi.fn(async (_wallet, _config, _game, _seconds, options) => { await transaction(options); approved = true; return { expiresAt: 4600n, transactionHash: "operator" }; }),
    balance: vi.fn(async () => ({ handle: `0x${"34".repeat(32)}` as `0x${string}`, balance: 5000000n, decimals: 6 })),
    operator: vi.fn(async () => approved),
  };
  f.verify.mockResolvedValue({ enabled: true, mode: "mock-token", stakeBaseUnits: 1000000n, reason: "Approved test simulation", blockNumber: f.game.blockNumber });
  const session = new MultiplayerSession(f.wallet, { verify: f.verify, read: f.read, fhe: f.fhe, context: async () => f.game.liveContext!, tokenOperations });
  const game = (phase: Phase = "LOBBY", ownStatus = 2) => ({ ...gameFixture(count, phase), stake: 1000000n, seats: gameFixture(count).seats.map(seat => ({ ...seat, fundingStatus: seat.seat === 0 ? ownStatus : 2 })) });
  return { f, session, tokenOperations, game };
}
describe("Sepolia mock-cUSDT simulation through the real game adapter", () => {
  it.each([2, 3, 4])("continues a funded %i-player match through final reveal and a confirmed mock payout", async count => {
    const { f, session, game } = fixture(count);
    await session.check(); await session.getDemoTokens(); await session.approveDemoOperator();
    f.game = { ...game(), seats: [] };
    f.steps.push({ method: "createGame", args: [[BigInt(count), 1000000n, 2n]], next: f.game });
    expect(await session.create(count)).toBe(1n);
    f.steps.push({ method: "joinGame", next: game("LOBBY", 1) }, { method: "confirmFunding", next: game() });
    expect(await session.act("join")).toBe(true);
    f.steps.push({ method: "startGame", next: game("DEALING") });
    for (let seat = 0; seat < count; seat++) {
      f.steps.push({ method: "dealBatch", next: game("PENDING_DISCLOSURE") }, { method: "resolveDisclosure", next: game(seat === count - 1 ? "STARTER_PENDING" : "DEALING") });
    }
    f.steps.push({ method: "resolveStarter", next: game("INITIAL_PEEK") });
    expect(await session.act("start")).toBe(true);
    f.steps.push({ method: "markReady", next: game("AWAITING_DRAW") });
    expect(await session.act("ready")).toBe(true);
    f.steps.push({ method: "drawCard", next: game("PENDING_DISCLOSURE") }, { method: "resolveDisclosure", next: game("AWAITING_DECISION") });
    expect(await session.act("draw")).toBe(true);
    f.steps.push({ method: "discardCard", next: game("PENDING_DISCLOSURE") }, { method: "resolveDisclosure", next: { ...game("NORMAL_SNAP"), deadline: 999n } });
    expect(await session.act("discard")).toBe(true);
    f.steps.push({ method: "resolveTimeout", next: game("CABO_DECISION") });
    await session.automaticTimeout();
    f.steps.push({ method: "callCabo", next: { ...game("AWAITING_DRAW"), activeSeat: 1, caboCalled: true, finalTurnsRemaining: count - 1 } });
    expect(await session.act("cabo")).toBe(true);
    expect(await session.act("draw")).toBe(false); // Another wallet's turn cannot be signed here.
    // Literal confirmed snapshots represent peers' final turns; this fixture computes no rules/outcomes.
    f.game = { ...game("FINAL_SNAP"), deadline: 999n, caboCalled: true };
    await session.refresh(1n);
    f.steps.push({ method: "resolveTimeout", next: game("FINAL_REVEAL") });
    const chunks = Math.ceil(count * 4 / 8);
    const finished = { ...game("FINISHED"), results: game().seats.map(seat => ({ seat: seat.seat, score: seat.seat === 0 ? -1 : 20, rank: seat.seat === 0 ? 1 : 2, winner: seat.seat === 0 })), demoPayouts: [{ seat: 0, amount: BigInt(count) * 1000000n }] };
    for (let chunk = 0; chunk < chunks; chunk++) f.steps.push({ method: "resolveFinalRevealChunk", next: chunk === chunks - 1 ? finished : game("FINAL_REVEAL") });
    expect(await session.act("timeout")).toBe(true);
    expect(mockTokenSettlement(session.getSnapshot().game!, f.wallet.address)?.complete).toBe(false);
    f.steps.push({ method: "claimPayout", next: { ...finished, liveContext: { ...finished.liveContext!, claimedSeats: [0] } } });
    expect(await session.act("claim")).toBe(true);
    expect(mockTokenSettlement(session.getSnapshot().game!, f.wallet.address)).toMatchObject({ complete: true, own: { amount: BigInt(count) * 1000000n, status: "claimed" } });
    expect(f.transactions.filter(tx => tx.method === "resolveFinalRevealChunk")).toHaveLength(chunks);
    expect(f.transactions.filter(tx => tx.method === "claimPayout")).toHaveLength(1);
    expect(f.steps).toEqual([]); session.returnToLobby(); expect(session.getSnapshot().game).toBeNull(); session.dispose();
  });
  it("requires every shared winner's claim before declaring all mock payouts complete", () => {
    const { f, session, game } = fixture(4);
    const finished = { ...game("FINISHED"), results: [{ seat: 0, score: -1, rank: 1, winner: true }, { seat: 1, score: -1, rank: 1, winner: true }], demoPayouts: [{ seat: 0, amount: 2000000n }, { seat: 1, amount: 2000000n }] };
    expect(mockTokenSettlement(finished, f.wallet.address)).toMatchObject({ complete: false, own: { status: "available" } });
    finished.liveContext = { ...finished.liveContext!, claimedSeats: [0] };
    expect(mockTokenSettlement(finished, f.wallet.address)).toMatchObject({ complete: false, own: { status: "claimed" } });
    finished.liveContext.claimedSeats = [0, 1];
    expect(mockTokenSettlement(finished, f.wallet.address)?.complete).toBe(true);
    expect(mockTokenSettlement(finished, "0x" + "99".repeat(20))?.own).toBeUndefined();
    finished.liveContext.claimedSeats = undefined;
    expect(mockTokenSettlement(finished, f.wallet.address)?.own?.status).toBe("unknown");
    expect(multiplayerChoices(finished, f.wallet.address)).toEqual([]); session.dispose();
  });
  it("keeps a rejected claim available and allows a deliberate retry", async () => {
    const { f, session, game } = fixture(2);
    f.game = { ...game("FINISHED"), results: [{ seat: 0, score: -1, rank: 1, winner: true }], demoPayouts: [{ seat: 0, amount: 2000000n }] }; await session.refresh(1n);
    f.signer.sendTransaction.mockRejectedValueOnce(Object.assign(new Error("Declined"), { code: 4001 }));
    expect(await session.act("claim")).toBe(false);
    expect(mockTokenSettlement(session.getSnapshot().game!, f.wallet.address)?.own?.status).toBe("available");
    f.steps.push({ method: "claimPayout", next: { ...f.game, liveContext: { ...f.game.liveContext!, claimedSeats: [0] } } });
    expect(await session.act("claim")).toBe(true); expect(f.transactions).toHaveLength(1); session.dispose();
  });
  it("recovers an interrupted payout receipt after reconnect without sending a second claim", async () => {
    const { f, session, tokenOperations, game } = fixture(2);
    const finished = { ...game("FINISHED"), results: [{ seat: 0, score: -1, rank: 1, winner: true }], demoPayouts: [{ seat: 0, amount: 2000000n }] };
    f.game = finished; await session.refresh(1n); await session.viewDemoBalance();
    const hash = "0x" + "88".repeat(32);
    f.signer.sendTransaction.mockResolvedValueOnce({ hash } as never);
    f.provider.getTransactionReceipt.mockRejectedValueOnce(new Error("RPC receipt interrupted"));
    expect(await session.act("claim")).toBe(false); expect(session.hasPendingTransaction()).toBe(true);
    expect(mockTokenSettlement(session.getSnapshot().game!, f.wallet.address)?.complete).toBe(false);
    session.dispose();
    f.game = { ...finished, liveContext: { ...finished.liveContext!, claimedSeats: [0] } };
    const restored = new MultiplayerSession(f.wallet, { verify: f.verify, read: f.read, fhe: f.fhe, context: async () => f.game.liveContext!, tokenOperations });
    await restored.check(); await restored.viewDemoBalance();
    expect(restored.hasPendingTransaction()).toBe(true); await restored.recoverTransaction();
    expect(restored.hasPendingTransaction()).toBe(false); expect(restored.getSnapshot().demo?.balance).toBeUndefined();
    expect(mockTokenSettlement(restored.getSnapshot().game!, f.wallet.address)?.complete).toBe(true);
    expect(await restored.act("claim")).toBe(false);
    expect(f.signer.sendTransaction).toHaveBeenCalledTimes(1); restored.dispose();
  });
  it("prevents overlapping claim requests while wallet confirmation is pending", async () => {
    const { f, session, game } = fixture(2);
    f.game = { ...game("FINISHED"), results: [{ seat: 0, score: -1, rank: 1, winner: true }] }; await session.refresh(1n);
    let release!: () => void, started!: () => void;
    const pending = new Promise<void>(resolve => { release = resolve; });
    const entered = new Promise<void>(resolve => { started = resolve; });
    const send = f.signer.sendTransaction.getMockImplementation()!;
    f.signer.sendTransaction.mockImplementationOnce(async tx => { started(); await pending; return send(tx); });
    f.steps.push({ method: "claimPayout", next: { ...f.game, liveContext: { ...f.game.liveContext!, claimedSeats: [0] } } });
    const first = session.act("claim"); await entered;
    expect(await session.act("claim")).toBe(false); release(); expect(await first).toBe(true);
    expect(f.signer.sendTransaction).toHaveBeenCalledTimes(1); session.dispose();
  });

  it.each([2, 3, 4])("sets up free test tokens and joins/funds a %i-player lobby", async count => {
    const { f, session, tokenOperations, game } = fixture(count);
    await session.check();
    expect(await session.getDemoTokens()).toBe(true);
    expect(tokenOperations.acquire).toHaveBeenCalledWith(f.wallet, demoTokenConfiguration(), "5", expect.any(Object));
    expect(await session.approveDemoOperator()).toBe(true);
    expect(tokenOperations.approve).toHaveBeenCalledWith(f.wallet, demoTokenConfiguration(), expect.any(String), 3600, expect.any(Object));
    expect(await session.viewDemoBalance()).toBe(true); expect(session.getSnapshot().demo?.balance).toBe(5000000n);
    f.game = { ...game(), seats: [] };
    f.steps.push({ method: "createGame", args: [[BigInt(count), 1000000n, 2n]], next: f.game });
    expect(await session.create(count)).toBe(1n);
    f.steps.push({ method: "joinGame", next: game("LOBBY", 1) }, { method: "confirmFunding", next: game() });
    expect(await session.act("join")).toBe(true);
    expect(session.getSnapshot().game?.seats[0].fundingStatus).toBe(2);
    expect(session.getSnapshot().demo?.balance).toBeUndefined();
    expect(multiplayerChoices(session.getSnapshot().game!, f.wallet.address).some(choice => choice.id === "start")).toBe(true);
    expect(f.transactions.map(tx => tx.method)).toEqual(["createGame", "joinGame", "confirmFunding"]);
    session.dispose();
  });
  it("prevents joining before operator authorization and never opens a wallet request", async () => {
    const { f, session, game } = fixture(); f.game = { ...game(), seats: [] }; await session.refresh(1n);
    expect(await session.act("join")).toBe(false); expect(f.transactions).toHaveLength(0);
    expect(session.getSnapshot().error).toContain("Approve the one-hour"); session.dispose();
  });
  it("blocks start while any seat needs funding and recovers public funding proofs", async () => {
    const { f, session, game } = fixture(3); f.game = game(); f.game.seats[1].fundingStatus = 1; await session.refresh(1n);
    expect(await session.act("start")).toBe(false); expect(f.transactions).toHaveLength(0);
    f.steps.push({ method: "confirmFunding", next: game() });
    expect(await session.act("funding")).toBe(true);
    expect(f.transactions[0].args.slice(0, 2)).toEqual([1n, 1n]); session.dispose();
  });
  it("handles rejected funding without retrying the stake and offers lobby exit", async () => {
    const { f, session, game } = fixture(2); await session.approveDemoOperator(); f.game = { ...game(), seats: [] }; await session.refresh(1n);
    f.steps.push({ method: "joinGame", next: game("LOBBY", 1) }, { method: "confirmFunding", next: game("LOBBY", 3) });
    expect(await session.act("join")).toBe(false); expect(session.getSnapshot().error).toContain("funding was rejected");
    expect(f.transactions.filter(tx => tx.method === "joinGame")).toHaveLength(1);
    f.steps.push({ method: "leaveLobby", next: { ...game(), seats: game().seats.slice(1) } });
    expect(await session.act("leave")).toBe(true); session.dispose();
  });
  it("claims only the connected winner's test-token allocation and prevents duplicate claims", async () => {
    const { f, session, game } = fixture(2); f.game = { ...game("FINISHED"), results: [{ seat: 0, score: -1, rank: 1, winner: true }, { seat: 1, score: 20, rank: 2, winner: false }], demoPayouts: [{ seat: 0, amount: 2000000n }] }; await session.refresh(1n);
    f.steps.push({ method: "claimPayout", args: [1n], next: { ...f.game, liveContext: { ...f.game.liveContext!, claimedSeats: [0] } } });
    expect(await session.act("claim")).toBe(true); expect(await session.act("claim")).toBe(false);
    expect(f.transactions.filter(tx => tx.method === "claimPayout")).toHaveLength(1);
    f.game.results![0].winner = false; await session.refresh(1n);
    expect(multiplayerChoices(f.game, f.wallet.address)).toEqual([]); session.dispose();
  });
  it("returns test-token funding after abandonment and clears private balances on disconnect", async () => {
    const { f, session, game } = fixture(2); f.game = game("ABANDONED"); await session.refresh(1n); await session.viewDemoBalance();
    f.steps.push({ method: "claimRefund", args: [1n], next: game("ABANDONED", 4) });
    expect(await session.act("refund")).toBe(true);
    expect(multiplayerChoices(f.game, f.wallet.address)).toEqual([]);
    session.dispose(); expect(session.getSnapshot().demo).toBeUndefined();
  });
});
