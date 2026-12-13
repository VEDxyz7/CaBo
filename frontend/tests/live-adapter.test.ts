import { Interface } from "ethers";
import { describe, expect, it, vi } from "vitest";
import {
  computeLiveGasLimit,
  createLiveLobbyAdapter,
  STAGE1_MIN_GAS_LIMITS,
  type AutoResolveProgress,
} from "@/game/adapters/live";
import { gameAbi } from "@/lib/web3/contracts";
import type { FheClientPort } from "@/lib/web3/fhe";
import type { ConnectedWallet } from "@/lib/web3/wallet";

const GAME = "0xcD3e964f3168f1BD3018FC44323Df1A4F1b703Ae";
const PLAYER = "0xE1321c60812850A77d8a72858a8777C20076E5EB";
const HANDLE_A = ("0x" + "55".repeat(32)) as `0x${string}`;
const HANDLE_B = ("0x" + "66".repeat(32)) as `0x${string}`;

function makeMockEnv(overrides?: {
  phase?: number;
  deadline?: bigint;
  recoveryDeadline?: bigint;
  lastProgressAt?: bigint;
  pendingKind?: number;
  handleCount?: number;
}) {
  const iface = new Interface(gameAbi);
  const createdTopic = iface.getEvent("GameCreated")!.topicHash;
  const createdData = iface.encodeEventLog("GameCreated", [1n, PLAYER, 1_000_000n, 2, 2]).data;
  const createdTopics = iface.encodeEventLog("GameCreated", [1n, PLAYER, 1_000_000n, 2, 2]).topics;

  const stateControl = {
    phase: overrides?.phase ?? 0,
    deadline: overrides?.deadline ?? 0n,
    recoveryDeadline: overrides?.recoveryDeadline ?? 0n,
    lastProgressAt: overrides?.lastProgressAt ?? 1_700_000_000n,
    pendingKind: overrides?.pendingKind ?? 7,
    handleCount: overrides?.handleCount ?? 1,
  };

  const sentTxs: Array<{ data: string; gasLimit?: bigint }> = [];
  let txCounter = 0;

  const provider = {
    getNetwork: vi.fn(async () => ({ chainId: 11_155_111n })),
    getCode: vi.fn(async () => "0x6080"),
    getBlock: vi.fn(async () => ({ number: 100, timestamp: 1_700_000_000, gasLimit: 30_000_000n })),
    estimateGas: vi.fn(async () => 1_800_000n),
    call: vi.fn(async (tx: { data: string }) => {
      const selector = tx.data.slice(0, 10);
      if (selector === iface.getFunction("getFundingValidityHandle")!.selector) {
        return iface.encodeFunctionResult("getFundingValidityHandle", [HANDLE_A]);
      }
      if (selector === iface.getFunction("getFundingStatus")!.selector) {
        return iface.encodeFunctionResult("getFundingStatus", [2]);
      }
      if (selector === iface.getFunction("getPendingDisclosure")!.selector) {
        return iface.encodeFunctionResult("getPendingDisclosure", [
          stateControl.pendingKind,
          1n,
          stateControl.handleCount,
          HANDLE_A,
          stateControl.handleCount === 2 ? HANDLE_B : "0x" + "00".repeat(32),
        ]);
      }
      if (selector === iface.getFunction("getSnapTransferSelector")!.selector) {
        return iface.encodeFunctionResult("getSnapTransferSelector", [HANDLE_A]);
      }
      if (selector === iface.getFunction("getFinalRevealProgress")!.selector) {
        return iface.encodeFunctionResult("getFinalRevealProgress", [8, 1, 0, false]);
      }
      if (selector === iface.getFunction("getFinalRevealChunk")!.selector) {
        return iface.encodeFunctionResult("getFinalRevealChunk", [1n, false, [HANDLE_A, HANDLE_B]]);
      }
      if (selector === iface.getFunction("getGameState")!.selector) {
        return iface.encodeFunctionResult("getGameState", [
          PLAYER,
          1,
          2,
          0,
          1_000_000n,
          2,
          stateControl.phase,
          stateControl.deadline,
          stateControl.recoveryDeadline,
          0,
          0,
          0,
          false,
          0,
          stateControl.lastProgressAt,
        ]);
      }
      if (selector === iface.getFunction("getDurations")!.selector) {
        return iface.encodeFunctionResult("getDurations", [[30n, 90n, 45n, 30n, 30n, 90n]]);
      }
      if (selector === iface.getFunction("getSeat")!.selector) {
        return iface.encodeFunctionResult("getSeat", [PLAYER, 1]);
      }
      if (selector === iface.getFunction("ready")!.selector) {
        return iface.encodeFunctionResult("ready", [false]);
      }
      if (selector === iface.getFunction("getPlayerHand")!.selector) {
        return iface.encodeFunctionResult("getPlayerHand", [[]]);
      }
      throw new Error(`Unexpected call selector ${selector}`);
    }),
    getTransactionReceipt: vi.fn(async (hash: string) => ({
      hash,
      status: 1,
      logs: [
        {
          address: GAME,
          topics: createdTopics.length ? createdTopics : [createdTopic],
          data: createdData,
          blockNumber: 100,
          blockHash: "0x" + "00".repeat(32),
          transactionHash: hash,
          index: 0,
          transactionIndex: 0,
        },
      ],
      blockNumber: 100,
      blockHash: "0x" + "00".repeat(32),
      index: 0,
      from: PLAYER,
      to: GAME,
      gasUsed: 200_000n,
      cumulativeGasUsed: 200_000n,
      gasPrice: 1n,
      type: 2,
      logsBloom: "0x" + "00".repeat(256),
    })),
  };

  const signer = {
    provider,
    getAddress: vi.fn(async () => PLAYER),
    sendTransaction: vi.fn(async (tx: { data: string; gasLimit?: bigint }) => {
      sentTxs.push(tx);
      txCounter += 1;
      const hash = `0x${String(txCounter).padStart(64, "0")}`;
      return {
        hash,
        wait: vi.fn(async () => provider.getTransactionReceipt(hash)),
      };
    }),
  };

  const wallet = {
    info: { uuid: "u", name: "Mock", icon: "", rdns: "mock" },
    address: PLAYER,
    provider,
    signer,
    eip1193Provider: { request: vi.fn() },
  } as unknown as ConnectedWallet;

  const fheClient: FheClientPort = {
    publicDecrypt: vi.fn(async () => ({
      abiEncodedClearValues: ("0x" + "00".repeat(31) + "01") as `0x${string}`,
      decryptionProof: ("0x" + "bb".repeat(64)) as `0x${string}`,
    })),
    privateDecrypt: vi.fn(),
  };

  return { wallet, fheClient, provider, sentTxs, iface, stateControl };
}

describe("live adapter (stages 1 and 2)", () => {
  it("computes explicit buffered gas limits with minimums and block cap", async () => {
    const { provider } = makeMockEnv();
    expect(await computeLiveGasLimit(provider as never, "joinGame", async () => 1_800_000n)).toBe(
      STAGE1_MIN_GAS_LIMITS.joinGame,
    );
    expect(await computeLiveGasLimit(provider as never, "joinGame", async () => 3_000_000n)).toBe(4_500_000n);
    expect(await computeLiveGasLimit(provider as never, "dealBatch", async () => 50_000_000n)).toBe(28_500_000n);
  });

  it("creates a preset-2 game, joins with >=4M gas, and confirms funding via publicDecrypt", async () => {
    const { wallet, fheClient, sentTxs } = makeMockEnv();
    const adapter = createLiveLobbyAdapter({
      wallet,
      fheClient,
      env: { NEXT_PUBLIC_GAME_ADDRESS: GAME },
    });

    const created = await adapter.createGame(1_000_000n, 2, 2);
    expect(created.gameId).toBe(1n);
    expect(created.gasLimit).toBeGreaterThanOrEqual(1_000_000n);

    const joined = await adapter.joinGame(1n);
    expect(joined.gasLimit).toBeGreaterThanOrEqual(4_000_000n);

    const confirmed = await adapter.confirmFunding(1n, 0);
    expect(confirmed.gasLimit).toBeGreaterThanOrEqual(1_500_000n);
    expect(fheClient.publicDecrypt).toHaveBeenCalledWith([HANDLE_A]);

    await adapter.startGame(1n);
    await adapter.leaveLobby(1n);
    await adapter.claimRefund(1n);
    await adapter.claimPayout(1n);
    expect(sentTxs).toHaveLength(7);
  });

  it("reads lobby, seat, and funding state", async () => {
    const { wallet, fheClient } = makeMockEnv();
    const adapter = createLiveLobbyAdapter({
      wallet,
      fheClient,
      env: { NEXT_PUBLIC_GAME_ADDRESS: GAME },
    });
    const lobby = await adapter.readLobbyState(1n);
    expect(lobby.preset).toBe(2);
    expect(lobby.durations).toEqual([30, 90, 45, 30, 30, 90]);
    expect(lobby.seats[0].fundingStatus).toBe("PENDING");
    expect(await adapter.readSeatFundingStatus(1n, 0)).toBe("CONFIRMED");
  });

  it("submits turn actions, powers, snaps, transfers, and final reveal chunks with explicit gas", async () => {
    const { wallet, fheClient, sentTxs } = makeMockEnv({ pendingKind: 10, handleCount: 2 });
    const adapter = createLiveLobbyAdapter({
      wallet,
      fheClient,
      env: { NEXT_PUBLIC_GAME_ADDRESS: GAME },
    });

    await adapter.dealBatch(1n);
    await adapter.markReady(1n);
    await adapter.drawCard(1n);
    await adapter.discardCard(1n);
    await adapter.replaceCard(1n, 0, 1);
    const snapResolved = await adapter.resolveDisclosure(1n);
    expect(snapResolved.gasLimit).toBeGreaterThanOrEqual(4_500_000n);
    expect(fheClient.publicDecrypt).toHaveBeenCalledWith([HANDLE_A, HANDLE_B]);

    await adapter.peekOwnCard(1n, 0, 1);
    await adapter.peekOpponentCard(1n, 1, 0, 2);
    await adapter.blindSwap(1n, 0, 0, 1, 1, 0, 2);
    await adapter.queenPeek(1n, 0, 0, 1, 1, 0, 2);
    await adapter.queenSwap(1n);
    await adapter.skipPower(1n);
    await adapter.snapOwnCard(1n, 0, 0, 1, 3);
    await adapter.snapOpponentCard(1n, 1, 0, 2, 3);
    await adapter.transferSnappedCard(1n, 0, 1);
    await adapter.callCabo(1n);
    await adapter.endTurn(1n);
    await adapter.resolveAllFinalRevealChunks(1n);
    expect(sentTxs).toHaveLength(18);
  });

  it("routes permissionless timeouts by phase and deadline", async () => {
    const { wallet, fheClient, stateControl } = makeMockEnv({
      phase: 8,
      deadline: 1_699_999_990n,
      lastProgressAt: 1_699_999_900n,
    });
    const adapter = createLiveLobbyAdapter({
      wallet,
      fheClient,
      env: { NEXT_PUBLIC_GAME_ADDRESS: GAME },
    });

    expect((await adapter.submitExpiredTimeout(1n)).action).toBe("resolveTimeout");

    stateControl.phase = 10;
    expect((await adapter.submitExpiredTimeout(1n)).action).toBe("resolveSnapTransferTimeout");

    stateControl.phase = 6;
    stateControl.deadline = 0n;
    stateControl.recoveryDeadline = 1_699_999_990n;
    expect((await adapter.submitExpiredTimeout(1n)).action).toBe("recoverPendingOperation");

    stateControl.lastProgressAt = 1_699_990_000n;
    expect((await adapter.submitExpiredTimeout(1n)).action).toBe("abandonGame");
  });

  it("auto-resolves pending public disclosures and emits progress stages", async () => {
    const { wallet, fheClient, stateControl } = makeMockEnv({ phase: 6, pendingKind: 7, handleCount: 1 });
    const adapter = createLiveLobbyAdapter({
      wallet,
      fheClient,
      env: { NEXT_PUBLIC_GAME_ADDRESS: GAME },
    });

    const stages: AutoResolveProgress["stage"][] = [];
    const result = await adapter.executeWithAutoResolve(
      1n,
      "drawCard",
      async () => {
        const res = await adapter.drawCard(1n);
        return res;
      },
      (progress) => {
        stages.push(progress.stage);
        if (progress.stage === "resolving") {
          stateControl.phase = 5;
        }
      },
    );

    expect(result.resolvedTxs).toHaveLength(1);
    expect(stages).toEqual(["sent", "confirming", "decrypting", "resolving", "done"]);
  });
});
