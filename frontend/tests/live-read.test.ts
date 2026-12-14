import { Interface } from "ethers";
import { describe, expect, it, vi } from "vitest";
import { readConfirmedGame, gameAbi } from "@/lib/web3/contracts";
import { createLiveReadAdapter } from "@/game/adapters/live";
import { SEPOLIA_DEPLOYMENT } from "@/lib/web3/config";
const iface = new Interface(gameAbi);
const wallet = (seat: number) => `0x${String(seat + 1).padStart(40, "0")}`;
function providerFor(phase = 0, count = 4, finalized = false) {
  const calls: string[] = [];
  const provider = {
    getNetwork: vi.fn(async () => ({ chainId: 11155111n })),
    getBlock: vi.fn(async () => ({ number: 100, timestamp: 1000 })),
    getCode: vi.fn(async () => "0x6080"),
    call: vi.fn(async (tx: { data: string; blockTag?: number }) => {
      expect(tx.blockTag).toBe(100);
      const parsed = iface.parseTransaction(tx)!;
      calls.push(parsed.name);
      const seat = parsed.args.length > 1 ? Number(parsed.args[1]) : 0;
      const out = (values: unknown[]) => iface.encodeFunctionResult(parsed.name, values);
      switch (parsed.name) {
        case "getGameState": return out([wallet(0), count, count, 0, 1000000n, 2, phase, 1030n, 1200n, 3, 38, 12, true, 0, 1000n]);
        case "getSeatOrder": return out([phase === 0 ? [] : Array.from({ length: count }, (_, i) => i)]);
        case "getDurations": return out([[30, 90, 45, 30, 30, 90]]);
        case "getEndgameState": return out([false, 0, 0]);
        case "getSeat": return out([wallet(seat), 2]);
        case "ready": return out([false]);
        case "getDrawnCard": return out(["0x" + "22".repeat(32), 99]);
        case "getPlayerHand": return out([[['0x' + '11'.repeat(32), seat + 1, true]]]);
        case "getPendingDisclosure": return out([4, 7, 1, '0x' + '11'.repeat(32), '0x' + '00'.repeat(32)]);
        case "getFinalRevealProgress": return out([count, 2, finalized ? 2 : 1, finalized]);
        case "getFinalRevealResults": return out([[-1, -1, 0, 5], [1, 1, 3, 4], [true, true, false, false], [1, 1, 0, 0]]);
        case "getRevealedCard": return out([seat, 0, seat + 1, 38]);
        default: throw new Error(`Unexpected ${parsed.name}`);
      }
    }),
  };
  return { provider, calls };
}
describe("single-block read-only adapter", () => {
  it.each([2, 3, 4])("loads %i lobby seats before seat order is populated", async count => {
    const { provider } = providerFor(0, count);
    const adapter = createLiveReadAdapter(provider as never);
    const game = await adapter.readGameState(1n);
    expect(adapter.gameAddress).toBe(SEPOLIA_DEPLOYMENT.gameAddress);
    expect(game.seats).toHaveLength(count);
    expect(game.preset).toBe(2);
    expect(game.maxPlayers).toBe(count);
    expect(game.durations).toEqual([30, 90, 45, 30, 30, 90]);
    expect(Object.keys(adapter).sort()).toEqual(["gameAddress", "readGameState"]);
  });
  it("waits for all verified chunks before reading any final values", async () => {
    const { provider, calls } = providerFor(13);
    const game = await createLiveReadAdapter(provider as never).readGameState(1n);
    expect(game.revealProgress).toEqual({ verified: 1, total: 2, finalized: false });
    expect(game.results).toBeUndefined();
    expect(calls).not.toContain("getFinalRevealResults");
    expect(calls).not.toContain("getRevealedCard");
  });
  it("reads finalized rankings and cards, excludes payout fields", async () => {
    const { provider } = providerFor(14, 4, true);
    const game = await createLiveReadAdapter(provider as never).readGameState(1n);
    expect(game.results?.map(row => row.rank)).toEqual([1, 1, 3, 4]);
    expect(game.results?.map(row => row.score)).toEqual([-1, -1, 0, 5]);
    expect(game.revealedCards).toHaveLength(4);
    expect(game.results?.some(row => "payout" in row)).toBe(false);
  });
  it("reads pending request identity and recovery deadline", async () => {
    const { provider } = providerFor(6);
    const game = await createLiveReadAdapter(provider as never).readGameState(1n);
    expect(game.pendingResolution).toEqual({ kind: 4, requestId: 7n });
    expect(game.recoveryDeadline).toBe(1200n);
  });
  it("uses a pinned viewer-authorized draw getter and never requests another player's draw", async () => {
    const { provider, calls } = providerFor(5, 4);
    const own = await readConfirmedGame(provider as never, SEPOLIA_DEPLOYMENT.gameAddress, 1n, wallet(0));
    expect(own.drawnCard?.instanceId).toBe(99n);
    expect(provider.call).toHaveBeenCalledWith(expect.objectContaining({ from: wallet(0), blockTag: 100 }));
    calls.length = 0;
    const opponent = await readConfirmedGame(provider as never, SEPOLIA_DEPLOYMENT.gameAddress, 1n, wallet(1));
    expect(opponent.drawnCard).toBeUndefined();
    expect(calls).not.toContain("getDrawnCard");
  });
  it("rejects unsupported chains and missing deployment code", async () => {
    const { provider } = providerFor();
    provider.getNetwork.mockResolvedValueOnce({ chainId: 1n });
    await expect(createLiveReadAdapter(provider as never).readGameState(1n)).rejects.toThrow("Sepolia-only");
    provider.getCode.mockResolvedValueOnce("0x");
    await expect(createLiveReadAdapter(provider as never).readGameState(1n)).rejects.toThrow("No contract code");
  });
});
