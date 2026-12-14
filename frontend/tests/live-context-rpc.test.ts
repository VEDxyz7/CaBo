import { describe, expect, it, vi } from "vitest";
import { createLiveContextReader, contextFromLogs } from "@/game/adapters/live-context";
import { gameInterface } from "@/lib/web3/contracts";
import { SEPOLIA_DEPLOYMENT } from "@/lib/web3/config";
import { gameFixture, handle, playerAddress } from "./helpers/multiplayer";
const start = SEPOLIA_DEPLOYMENT.gameBlock;
function log(name: string, args: unknown[], blockNumber: number) {
  return { ...gameInterface.encodeEventLog(name, args), blockNumber, index: 0, transactionHash: "0x" + "12".repeat(32) };
}
type Filter = { fromBlock: number; toBlock: number; topics: (null | string)[] };
describe("real-provider log limits and concurrent synchronization", () => {
  it("learns the RPC's 100-block limit without gaps and keeps incremental reads bounded", async () => {
    const grant = log("ViewAuthorized", [1n, playerAddress(0), 3, handle(3)], start + 101);
    const provider = { getLogs: vi.fn(async (filter: Filter) => {
      if (filter.toBlock - filter.fromBlock + 1 > 100) throw { info: { responseBody: '{"error":{"message":"ranges over 100 blocks are not supported on free plan"}}' } };
      return grant.blockNumber >= filter.fromBlock && grant.blockNumber <= filter.toBlock ? [grant] : [];
    }) };
    const read = createLiveContextReader(provider as never, SEPOLIA_DEPLOYMENT.gameAddress);
    const game = { ...gameFixture(2, "INITIAL_PEEK"), blockNumber: start + 250 };
    expect((await read(game, playerAddress(0))).visibleAuthorizations).toEqual([{ handle: handle(3), instanceId: "3" }]);
    const ranges = provider.getLogs.mock.calls.map(([filter]) => [filter.fromBlock - start, filter.toBlock - start]);
    expect(ranges).toEqual([[0, 250], [0, 99], [100, 199], [200, 250]]);
    expect((await read({ ...game, blockNumber: start + 251 }, playerAddress(0))).authorizations).toHaveLength(1);
    expect(provider.getLogs).toHaveBeenLastCalledWith(expect.objectContaining({ fromBlock: start + 249, toBlock: start + 251 }));
  });
  it("does not retry pruned history or connection errors as range errors", async () => {
    const provider = { getLogs: vi.fn(async () => { throw new Error("pruned history unavailable"); }) };
    await expect(createLiveContextReader(provider as never, SEPOLIA_DEPLOYMENT.gameAddress)(gameFixture(), playerAddress(0))).rejects.toThrow("pruned history");
    expect(provider.getLogs).toHaveBeenCalledTimes(1);
  });
  it("bounds shrinking even when one block exceeds a result limit", async () => {
    const provider = { getLogs: vi.fn(async () => { throw new Error("query returned more than 10000 results"); }) };
    const game = { ...gameFixture(), blockNumber: start };
    await expect(createLiveContextReader(provider as never, SEPOLIA_DEPLOYMENT.gameAddress)(game, playerAddress(0))).rejects.toThrow("query returned");
    expect(provider.getLogs).toHaveBeenCalledTimes(1);
  });
  it("replaces recent claim logs after a reorg instead of keeping a false paid state", async () => {
    const claim = log("PayoutClaimed", [1n, 0, 2000000n], start + 10);
    const provider = { getLogs: vi.fn(async () => [claim]) };
    const read = createLiveContextReader(provider as never, SEPOLIA_DEPLOYMENT.gameAddress);
    const game = { ...gameFixture(2, "FINISHED"), blockNumber: start + 10 };
    expect((await read(game, playerAddress(0))).claimedSeats).toEqual([0]);
    provider.getLogs.mockResolvedValue([]);
    expect((await read({ ...game, blockNumber: start + 11 }, playerAddress(0))).claimedSeats).toEqual([]);
  });
  it("keeps concurrent games' payout caches isolated", async () => {
    let release!: () => void;
    const pending = new Promise<void>(resolve => { release = resolve; });
    const provider = { getLogs: vi.fn(async (filter: Filter) => {
      const id = BigInt(filter.topics[1]!);
      if (id === 1n) await pending;
      return filter.fromBlock <= start ? [log("PayoutClaimed", [id, id === 1n ? 0 : 1, 2000000n], start)] : [];
    }) };
    const read = createLiveContextReader(provider as never, SEPOLIA_DEPLOYMENT.gameAddress);
    const a = { ...gameFixture(2, "FINISHED"), blockNumber: start + 10 };
    const b = { ...a, gameId: 2n };
    const first = read(a, playerAddress(0));
    expect((await read(b, playerAddress(0))).claimedSeats).toEqual([1]);
    release(); expect((await first).claimedSeats).toEqual([0]);
    expect((await read({ ...b, blockNumber: start + 11 }, playerAddress(0))).claimedSeats).toEqual([1]);
    expect(contextFromLogs([log("PayoutClaimed", [1n, 0, 2000000n], start)], playerAddress(0), b).claimedSeats).toEqual([]);
  });
  it("loads lobby seats/funding without unnecessary historical permission scans", async () => {
    const provider = { getLogs: vi.fn() };
    const context = await createLiveContextReader(provider as never, SEPOLIA_DEPLOYMENT.gameAddress)(gameFixture(4, "LOBBY"), playerAddress(0));
    expect(context.claimedSeats).toEqual([]); expect(context.authorizations).toEqual([]);
    expect(provider.getLogs).not.toHaveBeenCalled();
  });
});
