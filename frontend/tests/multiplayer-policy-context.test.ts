import { keccak256 } from "ethers";
import { describe, expect, it, vi } from "vitest";
import { verifyMultiplayerDeployment } from "@/lib/web3/multiplayer-policy";
import { gameInterface } from "@/lib/web3/contracts";
import { contextFromLogs } from "@/game/adapters/live-context";
import { projectLiveGame } from "@/game/adapters/live-view";
import { gameFixture, handle, playerAddress } from "./helpers/multiplayer";

describe("deployment capability gate", () => {
  function provider(minimum = 0n, chainId = 11155111n) {
    return { getNetwork: async () => ({ chainId }), getBlock: async () => ({ number: 123 }), getCode: vi.fn(async () => "0x6080"), call: vi.fn(async () => gameInterface.encodeFunctionResult("minStake", [minimum])) };
  }
  it("blocks the reported funded deployment even with a review flag", async () => {
    const result = await verifyMultiplayerDeployment(provider(1000000n) as never, { nonWagering: true, reviewedRuntimeCodeHash: keccak256("0x6080") });
    expect(result.enabled).toBe(false); expect(result.reason).toContain("funded seats");
  });
  it("requires both zero stake and a matching reviewed runtime hash", async () => {
    const p = provider();
    expect((await verifyMultiplayerDeployment(p as never, { nonWagering: false, reviewedRuntimeCodeHash: null })).enabled).toBe(false);
    expect((await verifyMultiplayerDeployment(p as never, { nonWagering: true, reviewedRuntimeCodeHash: keccak256("0x6081") })).enabled).toBe(false);
    expect((await verifyMultiplayerDeployment(p as never, { nonWagering: true, reviewedRuntimeCodeHash: keccak256("0x6080") })).enabled).toBe(true);
    expect(p.call).toHaveBeenLastCalledWith(expect.objectContaining({ blockTag: 123 }));
  });
  it("rejects the wrong network, no bytecode and unavailable RPC", async () => {
    await expect(verifyMultiplayerDeployment(provider(0n, 1n) as never)).rejects.toThrow("Sepolia-only");
    const p = provider(); p.getCode.mockResolvedValue("0x");
    await expect(verifyMultiplayerDeployment(p as never)).rejects.toThrow("no contract code");
    p.getCode.mockRejectedValue(new Error("RPC failure"));
    await expect(verifyMultiplayerDeployment(p as never)).rejects.toThrow("RPC failure");
  });
});
function event(name: string, args: unknown[], tx = "0x1") { return { ...gameInterface.encodeEventLog(name, args), transactionHash: tx }; }
describe("refresh-safe on-chain private grants and continuation events", () => {
  it("restores only this viewer's matching handle/instance grants and draw history", () => {
    const game = gameFixture(4, "CARD_POWER");
    const logs = [event("ViewAuthorized", [1n, playerAddress(0), 3, handle(3)]), event("ViewAuthorized", [1n, playerAddress(1), 5, handle(5)]), event("CardDrawn", [1n, 0, 4], "0x2")];
    game.liveContext = contextFromLogs(logs, playerAddress(0), game);
    expect(game.liveContext.authorizations).toEqual([{ handle: handle(3), instanceId: "3" }, { handle: handle(4), instanceId: "4" }]);
    const all = new Map(game.seats.flatMap(seat => seat.slots.map(slot => [slot.handle, 38n] as const)));
    const view = projectLiveGame(game, playerAddress(0), all, true);
    expect(view.players.flatMap(player => player.slots).filter(slot => slot.card.visibility === "private")).toHaveLength(0);
    game.seats[0].slots[2].instanceId = 300n;
    expect(projectLiveGame(game, playerAddress(0), all, true).players[0].slots[2].card.visibility).toBe("hidden");
  });
  it("shows initial cards only during the initial peek and power cards only in their current context", () => {
    const game = gameFixture(4, "INITIAL_PEEK");
    const initial = event("ViewAuthorized", [1n, playerAddress(0), 3, handle(3)]);
    game.liveContext = contextFromLogs([initial], playerAddress(0), game);
    const cards = new Map([[handle(3), 38n], [handle(5), 12n]]);
    expect(projectLiveGame(game, playerAddress(0), cards, true).players[0].slots[2].card.visibility).toBe("private");
    game.seats[0].ready = true;
    game.liveContext = contextFromLogs([initial], playerAddress(0), game);
    expect(projectLiveGame(game, playerAddress(0), cards, true).players[0].slots[2].card.visibility).toBe("hidden");
    game.phase = "NORMAL_SNAP";
    game.liveContext = contextFromLogs([initial, event("CardDrawn", [1n, 0, 99]), event("DiscardPublished", [1n, 2, 8, 8]), event("ViewAuthorized", [1n, playerAddress(0), 5, handle(5)], "0xpower"), event("PowerResolved", [1n, 0, 9])], playerAddress(0), game);
    expect(projectLiveGame(game, playerAddress(0), cards, true).players[1].slots[0].card.visibility).toBe("private");
    expect(projectLiveGame(game, playerAddress(1), cards, true).players[1].slots[0].card.visibility).toBe("hidden");
    expect(projectLiveGame(game, playerAddress(0), cards, true).players[0].slots[2].card.visibility).toBe("hidden");
  });
  it("restores Queen continuation after a reload and clears it when power ends", () => {
    const logs = [event("DiscardPublished", [1n, 2, 11, 11]), event("ViewAuthorized", [1n, playerAddress(0), 1, handle(1)], "0xqueen"), event("ViewAuthorized", [1n, playerAddress(0), 5, handle(5)], "0xqueen")];
    expect(contextFromLogs(logs, playerAddress(0)).queenPairReady).toBe(true);
    expect(contextFromLogs([...logs, event("PowerResolved", [1n, 0, 12])], playerAddress(0)).queenPairReady).toBe(false);
    expect(contextFromLogs(logs, playerAddress(1)).queenPairReady).toBe(false);
  });
  it("uses the recorded snapper, independent of active turn, for transfer selection", () => {
    const logs = [event("SnapTransferRequested", [1n, 2, 1, 0, 1030])];
    expect(contextFromLogs(logs, playerAddress(2)).transferSeat).toBe(2);
    expect(contextFromLogs([...logs, event("SnapTransferCompleted", [1n, 2, 1, 0, 9, 0, false])], playerAddress(2)).transferSeat).toBeUndefined();
  });
});
