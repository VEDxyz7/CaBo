import { expect, vi } from "vitest";
import { gameInterface, type ConfirmedGame, type Handle } from "@/lib/web3/contracts";
import { PHASES, PRESET_CLOCKS, type Phase } from "@/game/types";
import { MultiplayerSession } from "@/game/live/session";
import { SEPOLIA_DEPLOYMENT } from "@/lib/web3/config";
import type { ConnectedWallet } from "@/lib/web3/wallet";
import type { MultiplayerCapability } from "@/lib/web3/multiplayer-policy";
import type { ZamaFheClient } from "@/lib/web3/zama";
export const playerAddress = (seat: number) => `0x${String(seat + 1).padStart(40, "0")}`;
export const handle = (id: number) => `0x${String(id).padStart(64, "0")}` as Handle;
export function gameFixture(count = 4, phase: Phase = "AWAITING_DRAW"): ConfirmedGame {
  return { mode: "live", gameId: 1n, creator: playerAddress(0), blockNumber: SEPOLIA_DEPLOYMENT.gameBlock + 100, blockTimestamp: 1000,
    phase, preset: 2, maxPlayers: count, lastProgressAt: 999n, activeSeat: 0, deadline: 1090n, recoveryDeadline: 1200n,
    discardVersion: 1n, discardCardId: 38, currentPower: 0, durations: [...PRESET_CLOCKS[2]], caboCalled: false, caboCallerSeat: 0, finalTurnsRemaining: 0,
    seats: Array.from({ length: count }, (_, seat) => ({ seat, wallet: playerAddress(seat), ready: false,
      slots: Array.from({ length: 4 }, (_, slot) => ({ slot, handle: handle(seat * 4 + slot + 1), instanceId: BigInt(seat * 4 + slot + 1), occupied: true })) })),
    liveContext: { viewer: playerAddress(0), claimedSeats: [], authorizations: [], queenPairReady: false },
  };
}
export interface PreparedStep { method: string; next: ConfirmedGame; args?: readonly unknown[] }
/** Scripted RPC receipts and literal snapshots. This does not implement CABO rules or scoring. */
export function multiplayerFixture(count = 4, phase: Phase = "AWAITING_DRAW") {
  let game = gameFixture(count, phase), serial = 0, verified = 0;
  const steps: PreparedStep[] = [], transactions: { method: string; args: readonly unknown[]; gasLimit: bigint }[] = [];
  const receipts = new Map<string, PreparedStep>();
  const applyReceipt = (hash: string) => { const step = receipts.get(hash); if (step) { game = step.next; if (step.method === "resolveFinalRevealChunk") verified++; receipts.delete(hash); } };
  const receipt = (hash: string) => ({ hash, status: 1, logs: [{ address: SEPOLIA_DEPLOYMENT.gameAddress, ...gameInterface.encodeEventLog("GameCreated", [1n, playerAddress(0), 0n, count, 2]), blockNumber: game.blockNumber, transactionHash: hash, index: 0 }] });
  const provider = {
    getNetwork: vi.fn(async () => ({ chainId: 11155111n })), getCode: vi.fn(async () => "0x6080"),
    getBlock: vi.fn(async () => ({ number: game.blockNumber, timestamp: game.blockTimestamp, gasLimit: 30_000_000n })),
    getTransactionReceipt: vi.fn(async (hash: string) => { applyReceipt(hash); return receipt(hash); }), waitForTransaction: vi.fn(async (hash: string) => receipt(hash)),
    call: vi.fn(async (tx: { data: string }) => {
      const parsed = gameInterface.parseTransaction(tx)!;
      const encode = (values: unknown[]) => gameInterface.encodeFunctionResult(parsed.name, values);
      switch (parsed.name) {
        case "getGameState": return encode([game.creator, game.seats.length, game.maxPlayers, game.activeSeat, 0, 2, PHASES.indexOf(game.phase), game.deadline, game.recoveryDeadline, game.discardVersion, game.discardCardId ?? 0, 0, game.discardCardId !== null, game.currentPower, game.lastProgressAt]);
        case "getFundingValidityHandle": return encode([handle(50)]);
        case "getFundingStatus": return encode([game.seats.find(seat => seat.seat === Number(parsed.args[1]))?.fundingStatus ?? 0]);
        case "getPendingDisclosure": return encode([game.phase === "SNAP_VALIDATION" ? 10 : 7, 1, game.phase === "SNAP_VALIDATION" ? 2 : 1, handle(1), handle(2)]);
        case "getFinalRevealProgress": return encode([count * 4, Math.ceil(count * 4 / 8), verified, game.phase === "FINISHED"]);
        case "getFinalRevealChunk": return encode([1, Number(parsed.args[1]) < verified, [handle(1), handle(2)]]);
        case "getSnapTransferSelector": return encode([handle(1)]);
        case "getFinalRevealResults": return encode([[-1, -1, 0, 5], [1, 1, 3, 4], [true, true, false, false], [0, 0, 0, 0]]);
        default: throw new Error(`Unexpected fixture read ${parsed.name}`);
      }
    }),
  };
  const signer = { provider, getAddress: vi.fn(async () => playerAddress(0)),
    sendTransaction: vi.fn(async (tx: { data: string; gasLimit: bigint }) => {
      const parsed = gameInterface.parseTransaction(tx)!;
      const step = steps.shift();
      expect(step?.method).toBe(parsed.name);
      if (step?.args) expect([...parsed.args]).toEqual(step.args);
      transactions.push({ method: parsed.name, args: [...parsed.args], gasLimit: tx.gasLimit });
      const hash = `0x${String(++serial).padStart(64, "0")}`;
      receipts.set(hash, step!);
      return { hash, wait: async () => { applyReceipt(hash); return receipt(hash); } };
    }),
  };
  const wallet = { address: playerAddress(0), provider, signer, info: { uuid: "fixture", name: "Fixture wallet", rdns: "fixture.wallet", icon: "" }, eip1193Provider: { request: vi.fn() } } as unknown as ConnectedWallet;
  const fhe = { publicDecrypt: vi.fn(async () => ({ abiEncodedClearValues: "0x01", decryptionProof: "0x02" })), privateDecrypt: vi.fn(async (_context, handles: Handle[]) => new Map(handles.map(handle => [handle, 38n]))) } as unknown as ZamaFheClient;
  const verify = vi.fn<() => Promise<MultiplayerCapability>>(async () => ({ enabled: true, reason: "Offline reviewed compatible fixture", blockNumber: game.blockNumber }));
  const read = vi.fn(async () => ({ ...game, seats: game.seats.map(seat => ({ ...seat, slots: seat.slots.map(slot => ({ ...slot })) })) }));
  const session = new MultiplayerSession(wallet, { verify, read, fhe, context: async () => ({ ...game.liveContext!, visibleAuthorizations: game.liveContext!.authorizations }) });
  return { session, wallet, provider, signer, fhe, verify, read, transactions, steps, get game() { return game; }, set game(next: ConfirmedGame) { game = next; } };
}
