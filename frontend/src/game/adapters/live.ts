import { Contract, ZeroAddress, getAddress } from "ethers";
import type { Provider, TransactionResponse } from "ethers";
import { readLiveConfig, type LiveConfig } from "@/lib/web3/config";
import { readConfirmedGame, gameAbi, gameInterface, type Handle } from "@/lib/web3/contracts";
import type { FheClientPort } from "@/lib/web3/fhe";
import { trackTransaction, type TransactionState } from "@/lib/web3/lifecycle";
import { assertSepoliaChainId, SEPOLIA_CHAIN_ID, type ConnectedWallet } from "@/lib/web3/wallet";
import { PHASES, type Phase, type PlayerView, type SlotView } from "@/game/types";

export const FUNDING_STATUSES = [
  "NONE",
  "PENDING",
  "CONFIRMED",
  "REJECTED",
  "REFUNDED",
] as const;
export type FundingStatus = (typeof FUNDING_STATUSES)[number];

export const STAGE1_MIN_GAS_LIMITS = {
  createGame: 1_000_000n,
  joinGame: 4_000_000n,
  confirmFunding: 1_500_000n,
  startGame: 500_000n,
  leaveLobby: 1_650_000n,
  claimRefund: 1_650_000n,
  claimPayout: 2_000_000n,
  dealBatch: 10_000_000n,
} as const;

export const LIVE_MIN_GAS_LIMITS = {
  ...STAGE1_MIN_GAS_LIMITS,
  resolveStarter: 1_500_000n,
  markReady: 500_000n,
  drawCard: 3_300_000n,
  discardCard: 500_000n,
  replaceCard: 2_000_000n,
  resolveDisclosure: 2_000_000n,
  resolveDisclosureSnap: 6_200_000n,
  peekOwnCard: 500_000n,
  peekOpponentCard: 500_000n,
  blindSwap: 1_000_000n,
  queenPeek: 500_000n,
  queenSwap: 1_000_000n,
  skipPower: 500_000n,
  snap: 2_500_000n,
  transferSnappedCard: 1_000_000n,
  resolveSnapTransferTimeout: 1_500_000n,
  callCabo: 500_000n,
  continueAfterSnapWindow: 500_000n,
  resolveTimeout: 1_500_000n,
  resolveTimeoutFinalSnap: 9_000_000n,
  recoverPendingOperation: 1_500_000n,
  abandonGame: 500_000n,
  resolveFinalRevealChunk: 2_000_000n,
} as const;

export type Stage1GasOperation = keyof typeof STAGE1_MIN_GAS_LIMITS;
export type LiveGasOperation = keyof typeof LIVE_MIN_GAS_LIMITS;

export type AutoResolveProgressStage =
  | "sent"
  | "confirming"
  | "decrypting"
  | "resolving"
  | "done"
  | "failed";

export interface AutoResolveProgress {
  readonly stage: AutoResolveProgressStage;
  readonly operation: string;
  readonly txHash?: string;
  readonly pendingKind?: number;
  readonly attempt?: number;
  readonly error?: string;
}

export interface PendingDisclosureInfo {
  readonly kind: number;
  readonly requestId: bigint;
  readonly handleCount: number;
  readonly handles: readonly Handle[];
}

export interface FinalRevealState {
  readonly cardCount: number;
  readonly chunkCount: number;
  readonly verifiedChunkCount: number;
  readonly finalized: boolean;
  readonly results?: {
    readonly scores: readonly number[];
    readonly ranks: readonly number[];
    readonly winners: readonly boolean[];
    readonly payouts: readonly bigint[];
  };
}

export interface LiveSeatState {
  readonly seat: number;
  readonly wallet: string;
  readonly ready: boolean;
  readonly fundingStatus: FundingStatus;
  readonly slots: readonly SlotView[];
}

export interface LiveLobbyState {
  readonly gameId: bigint;
  readonly creator: string;
  readonly stake: bigint;
  readonly maxPlayers: number;
  readonly seatCount: number;
  readonly preset: number;
  readonly phase: Phase;
  readonly lastProgressAt: bigint;
  readonly deadline: bigint;
  readonly durations: readonly number[];
  readonly seats: readonly LiveSeatState[];
}

export interface LiveAdapterOptions {
  readonly wallet: ConnectedWallet;
  readonly fheClient: FheClientPort;
  readonly gameAddress?: string;
  readonly env?: Record<string, string | undefined>;
  readonly beforeTransaction?: () => Promise<void>;
  readonly disableAbandonment?: boolean;
  readonly onTransactionState?: (state: TransactionState) => void;
}

export interface LiveTxResult {
  readonly txHash: string;
  readonly gasLimit: bigint;
}

export async function computeLiveGasLimit(
  provider: Provider,
  operation: LiveGasOperation,
  estimateFn?: () => Promise<bigint>,
): Promise<bigint> {
  const minGas = LIVE_MIN_GAS_LIMITS[operation];
  let estimate = 0n;
  if (typeof estimateFn === "function") {
    try {
      estimate = BigInt(await estimateFn());
    } catch {
      estimate = 0n;
    }
  }
  const buffered = (estimate * 3n + 1n) / 2n;
  const target = buffered > minGas ? buffered : minGas;
  const block = await provider.getBlock("latest");
  if (block && block.gasLimit > 0n) {
    const cap = (block.gasLimit * 95n) / 100n;
    return target < cap ? target : cap;
  }
  return target;
}

function resolveGameAddress(options: LiveAdapterOptions): string {
  if (options.gameAddress) {
    const config: LiveConfig = readLiveConfig({ NEXT_PUBLIC_GAME_ADDRESS: options.gameAddress });
    if (!config.gameAddress) throw new Error("Game address is required.");
    return config.gameAddress;
  }
  const config = readLiveConfig(options.env ?? process.env);
  if (!config.gameAddress) {
    throw new Error("NEXT_PUBLIC_GAME_ADDRESS is not configured in config.ts.");
  }
  return config.gameAddress;
}

export function toFundingStatus(value: bigint | number): FundingStatus {
  const status = FUNDING_STATUSES[Number(value)];
  if (!status) {
    throw new Error(`Unsupported funding status: ${String(value)}`);
  }
  return status;
}

export function toPlayerView(seatState: LiveSeatState): PlayerView {
  return {
    seat: seatState.seat,
    name: `Seat ${seatState.seat + 1}`,
    wallet: seatState.wallet,
    ready: seatState.ready,
    slots: [...seatState.slots],
  };
}

export function createLiveLobbyAdapter(options: LiveAdapterOptions) {
  const { wallet, fheClient } = options;
  const gameAddress = resolveGameAddress(options);

  const assertReady = async () => {
    assertSepoliaChainId((await wallet.provider.getNetwork()).chainId);
    const signerAddress = getAddress(await wallet.signer.getAddress());
    if (signerAddress !== getAddress(wallet.address)) {
      throw new Error("Connected signer does not match the selected wallet account.");
    }
    if ((await wallet.provider.getCode(gameAddress)) === "0x") {
      throw new Error("No deployed game contract at the configured address.");
    }
  };

  const readContract = () => new Contract(gameAddress, gameAbi, wallet.provider);
  const writeContract = () => new Contract(gameAddress, gameAbi, wallet.signer);

  const sendContractCall = async (
    contractMethod: string,
    gasOperation: LiveGasOperation,
    args: readonly unknown[],
    refresh: () => Promise<void> = async () => undefined,
  ): Promise<LiveTxResult> => {
    await options.beforeTransaction?.();
    await assertReady();
    const contract = writeContract();
    const method = contract.getFunction(contractMethod);
    const gasLimit = await computeLiveGasLimit(
      wallet.provider,
      gasOperation,
      () => method.estimateGas(...args),
    );
    let submittedTx: TransactionResponse | null = null;
    let failedError: string | null = null;

    await trackTransaction(
      async () => {
        const tx = (await method(...args, { gasLimit, chainId: SEPOLIA_CHAIN_ID })) as TransactionResponse;
        submittedTx = tx;
        return tx;
      },
      (state) => {
        if (state.stage === "error" || state.stage === "rejected") {
          failedError = state.message ?? "Transaction failed.";
        }
        options.onTransactionState?.(state);
      },
      refresh,
    );

    if (failedError !== null || !submittedTx) {
      throw new Error(failedError ?? `Transaction for ${contractMethod} did not confirm.`);
    }
    return { txHash: (submittedTx as TransactionResponse).hash, gasLimit };
  };

  const sendStage1Tx = (
    operation: Stage1GasOperation,
    args: readonly unknown[],
    refresh: () => Promise<void> = async () => undefined,
  ): Promise<LiveTxResult> => sendContractCall(operation, operation, args, refresh);

  const readSeatFundingStatus = async (gameId: bigint, seat: number): Promise<FundingStatus> => {
    assertSepoliaChainId((await wallet.provider.getNetwork()).chainId);
    const status = (await readContract().getFundingStatus(gameId, seat)) as bigint;
    return toFundingStatus(status);
  };

  const readLobbyState = async (gameId: bigint): Promise<LiveLobbyState> => {
    assertSepoliaChainId((await wallet.provider.getNetwork()).chainId);
    const block = await wallet.provider.getBlock("latest");
    if (!block) throw new Error("No confirmed block is available.");
    const contract = readContract();
    const at = { blockTag: block.number };
    const [state, durations] = await Promise.all([
      contract.getGameState(gameId, at),
      contract.getDurations(gameId, at),
    ]);
    const phase = PHASES[Number(state.phase)];
    if (!phase) throw new Error("Unsupported contract phase.");

    const maxPlayers = Number(state.maxPlayers);
    const seatRows = await Promise.all(
      Array.from({ length: maxPlayers }, async (_, seat): Promise<LiveSeatState | null> => {
        const seatState = await contract.getSeat(gameId, seat, at);
        const walletAddress = String(seatState.wallet ?? seatState[0]);
        if (walletAddress === ZeroAddress) return null;
        const [ready, hand] = await Promise.all([
          contract.ready(gameId, seat, at),
          contract.getPlayerHand(gameId, seat, at),
        ]);
        const slots: SlotView[] = Array.from(
          hand as Array<{ card: Handle; instanceId: bigint; occupied: boolean }>,
          (slot, index) => ({
            slot: index,
            instanceId: slot.instanceId.toString(),
            occupied: Boolean(slot.occupied),
            card: { visibility: "hidden" },
          }),
        );
        return {
          seat,
          wallet: walletAddress,
          ready: Boolean(ready),
          fundingStatus: toFundingStatus(seatState.status ?? seatState[1]),
          slots,
        };
      }),
    );

    return {
      gameId,
      creator: String(state.creator),
      stake: BigInt(state.stakeAmount),
      maxPlayers,
      seatCount: Number(state.seatCount),
      preset: Number(state.preset),
      phase,
      lastProgressAt: BigInt(state.lastProgressAt),
      deadline: BigInt(state.deadline),
      durations: Array.from(durations as bigint[], Number),
      seats: seatRows.filter((row): row is LiveSeatState => row !== null),
    };
  };

  const createGame = async (
    stake: bigint,
    maxPlayers: number,
    preset = 2,
  ): Promise<LiveTxResult & { readonly gameId: bigint | null }> => {
    if (maxPlayers < 2 || maxPlayers > 4) {
      throw new RangeError("maxPlayers must be between 2 and 4.");
    }
    if (preset < 0 || preset > 2) {
      throw new RangeError("preset must be 0 (Standard), 1 (Relaxed), or 2 (Demo).");
    }
    const result = await sendStage1Tx("createGame", [{ maxPlayers, stake, preset }]);
    const receipt = await wallet.provider.getTransactionReceipt(result.txHash);
    let gameId: bigint | null = null;
    if (receipt) {
      for (const log of receipt.logs) {
        if (log.address.toLowerCase() !== gameAddress.toLowerCase()) continue;
        try {
          const parsed = gameInterface.parseLog({ topics: [...log.topics], data: log.data });
          if (parsed?.name === "GameCreated") {
            gameId = BigInt(parsed.args.gameId);
            break;
          }
        } catch {
          // Ignore non-matching logs.
        }
      }
    }
    return { ...result, gameId };
  };

  const joinGame = (gameId: bigint): Promise<LiveTxResult> =>
    sendStage1Tx("joinGame", [gameId]);

  const confirmFunding = async (gameId: bigint, seat: number): Promise<LiveTxResult> => {
    await assertReady();
    const handle = String(await readContract().getFundingValidityHandle(gameId, seat)) as Handle;
    const proof = await fheClient.publicDecrypt([handle]);
    return sendStage1Tx("confirmFunding", [
      gameId,
      seat,
      proof.abiEncodedClearValues,
      proof.decryptionProof,
    ]);
  };

  const startGame = (gameId: bigint): Promise<LiveTxResult> =>
    sendStage1Tx("startGame", [gameId]);

  const leaveLobby = (gameId: bigint): Promise<LiveTxResult> =>
    sendStage1Tx("leaveLobby", [gameId]);

  const claimRefund = (gameId: bigint): Promise<LiveTxResult> =>
    sendStage1Tx("claimRefund", [gameId]);

  const claimPayout = (gameId: bigint): Promise<LiveTxResult> =>
    sendStage1Tx("claimPayout", [gameId]);

  const readPendingDisclosure = async (gameId: bigint): Promise<PendingDisclosureInfo> => {
    assertSepoliaChainId((await wallet.provider.getNetwork()).chainId);
    const pending = await readContract().getPendingDisclosure(gameId);
    const handleCount = Number(pending.handleCount);
    const handles: Handle[] = handleCount === 2
      ? [pending.handle0 as Handle, pending.handle1 as Handle]
      : [pending.handle0 as Handle];
    return {
      kind: Number(pending.kind),
      requestId: BigInt(pending.requestId),
      handleCount,
      handles,
    };
  };

  const dealBatch = (gameId: bigint): Promise<LiveTxResult> =>
    sendStage1Tx("dealBatch", [gameId]);

  const resolveStarter = async (gameId: bigint): Promise<LiveTxResult> => {
    const pending = await readPendingDisclosure(gameId);
    const proof = await fheClient.publicDecrypt(pending.handles);
    return sendContractCall("resolveStarter", "resolveStarter", [
      gameId,
      proof.abiEncodedClearValues,
      proof.decryptionProof,
    ]);
  };

  const markReady = (gameId: bigint): Promise<LiveTxResult> =>
    sendContractCall("markReady", "markReady", [gameId]);

  const drawCard = (gameId: bigint): Promise<LiveTxResult> =>
    sendContractCall("drawCard", "drawCard", [gameId]);

  const discardCard = (gameId: bigint): Promise<LiveTxResult> =>
    sendContractCall("discardCard", "discardCard", [gameId]);

  const replaceCard = (gameId: bigint, slot: number, instanceId: number): Promise<LiveTxResult> =>
    sendContractCall("replaceCard", "replaceCard", [gameId, slot, instanceId]);

  const resolveDisclosure = async (gameId: bigint): Promise<LiveTxResult & { readonly kind: number }> => {
    const pending = await readPendingDisclosure(gameId);
    const proof = await fheClient.publicDecrypt(pending.handles);
    const gasOp: LiveGasOperation = pending.kind === 10 ? "resolveDisclosureSnap" : "resolveDisclosure";
    const result = await sendContractCall("resolveDisclosure", gasOp, [
      gameId,
      proof.abiEncodedClearValues,
      proof.decryptionProof,
    ]);
    return { ...result, kind: pending.kind };
  };

  const peekOwnCard = (gameId: bigint, slot: number, instanceId: number): Promise<LiveTxResult> =>
    sendContractCall("peekOwnCard", "peekOwnCard", [gameId, slot, instanceId]);

  const peekOpponentCard = (
    gameId: bigint,
    targetSeat: number,
    slot: number,
    instanceId: number,
  ): Promise<LiveTxResult> =>
    sendContractCall("peekOpponentCard", "peekOpponentCard", [gameId, targetSeat, slot, instanceId]);

  const blindSwap = (
    gameId: bigint,
    seatA: number,
    slotA: number,
    instanceA: number,
    seatB: number,
    slotB: number,
    instanceB: number,
  ): Promise<LiveTxResult> =>
    sendContractCall("blindSwap", "blindSwap", [gameId, seatA, slotA, instanceA, seatB, slotB, instanceB]);

  const queenPeek = (
    gameId: bigint,
    seatA: number,
    slotA: number,
    instanceA: number,
    seatB: number,
    slotB: number,
    instanceB: number,
  ): Promise<LiveTxResult> =>
    sendContractCall("queenPeek", "queenPeek", [gameId, seatA, slotA, instanceA, seatB, slotB, instanceB]);

  const queenSwap = (gameId: bigint): Promise<LiveTxResult> =>
    sendContractCall("queenSwap", "queenSwap", [gameId]);

  const skipPower = (gameId: bigint): Promise<LiveTxResult> =>
    sendContractCall("skipPower", "skipPower", [gameId]);

  const snapOwnCard = (
    gameId: bigint,
    ownSeat: number,
    slot: number,
    instanceId: number,
    expectedDiscardVersion: number,
  ): Promise<LiveTxResult> =>
    sendContractCall("snap", "snap", [gameId, ownSeat, slot, instanceId, expectedDiscardVersion]);

  const snapOpponentCard = (
    gameId: bigint,
    targetSeat: number,
    slot: number,
    instanceId: number,
    expectedDiscardVersion: number,
  ): Promise<LiveTxResult> =>
    sendContractCall("snap", "snap", [gameId, targetSeat, slot, instanceId, expectedDiscardVersion]);

  const transferSnappedCard = (
    gameId: bigint,
    sourceSlot: number,
    sourceInstanceId: number,
  ): Promise<LiveTxResult> =>
    sendContractCall("transferSnappedCard", "transferSnappedCard", [gameId, sourceSlot, sourceInstanceId]);

  const resolveSnapTransferTimeout = async (gameId: bigint): Promise<LiveTxResult> => {
    await assertReady();
    const selector = String(await readContract().getSnapTransferSelector(gameId)) as Handle;
    const proof = await fheClient.publicDecrypt([selector]);
    return sendContractCall("resolveSnapTransferTimeout", "resolveSnapTransferTimeout", [
      gameId,
      proof.abiEncodedClearValues,
      proof.decryptionProof,
    ]);
  };

  const callCabo = (gameId: bigint): Promise<LiveTxResult> =>
    sendContractCall("callCabo", "callCabo", [gameId]);

  const continueAfterSnapWindow = (gameId: bigint): Promise<LiveTxResult> =>
    sendContractCall("continueAfterSnapWindow", "continueAfterSnapWindow", [gameId]);

  const endTurn = continueAfterSnapWindow;

  const abandonGame = (gameId: bigint): Promise<LiveTxResult> =>
    sendContractCall("abandonGame", "abandonGame", [gameId]);

  const submitExpiredTimeout = async (gameId: bigint): Promise<LiveTxResult & { readonly action: string }> => {
    await assertReady();
    const block = await wallet.provider.getBlock("latest");
    if (!block) throw new Error("No confirmed block is available.");
    const now = BigInt(block.timestamp);
    const state = await readContract().getGameState(gameId);
    const phaseIndex = Number(state.phase);
    const deadline = BigInt(state.deadline);
    const recoveryDeadline = BigInt(state.recoveryDeadline);
    const lastProgressAt = BigInt(state.lastProgressAt);

    if (!options.disableAbandonment && phaseIndex < 14 && lastProgressAt > 0n && now >= lastProgressAt + 1800n) {
      const res = await abandonGame(gameId);
      return { ...res, action: "abandonGame" };
    }
    if (phaseIndex === 10 && deadline > 0n && now >= deadline) {
      const res = await resolveSnapTransferTimeout(gameId);
      return { ...res, action: "resolveSnapTransferTimeout" };
    }
    if ([3, 4, 5, 7, 8, 11, 12].includes(phaseIndex) && deadline > 0n && now >= deadline) {
      const gasOp: LiveGasOperation = phaseIndex === 12 ? "resolveTimeoutFinalSnap" : "resolveTimeout";
      const res = await sendContractCall("resolveTimeout", gasOp, [gameId]);
      return { ...res, action: "resolveTimeout" };
    }
    if ([2, 6, 9].includes(phaseIndex) && recoveryDeadline > 0n && now >= recoveryDeadline) {
      const res = await sendContractCall("recoverPendingOperation", "recoverPendingOperation", [gameId]);
      return { ...res, action: "recoverPendingOperation" };
    }
    throw new Error(`No timeout or recovery deadline has expired for phase ${PHASES[phaseIndex] ?? phaseIndex}.`);
  };

  const readFinalRevealState = async (gameId: bigint): Promise<FinalRevealState> => {
    assertSepoliaChainId((await wallet.provider.getNetwork()).chainId);
    const contract = readContract();
    const progress = await contract.getFinalRevealProgress(gameId);
    const finalized = Boolean(progress.finalized);
    let results: FinalRevealState["results"];
    if (finalized) {
      const raw = await contract.getFinalRevealResults(gameId);
      results = {
        scores: Array.from(raw[0] as bigint[], Number),
        ranks: Array.from(raw[1] as bigint[], Number),
        winners: Array.from(raw[2] as boolean[]),
        payouts: Array.from(raw[3] as bigint[], (v) => BigInt(v)),
      };
    }
    return {
      cardCount: Number(progress.cardCount),
      chunkCount: Number(progress.chunkCount),
      verifiedChunkCount: Number(progress.verifiedChunkCount),
      finalized,
      ...(results ? { results } : {}),
    };
  };

  const resolveFinalRevealChunk = async (gameId: bigint, chunkIndex: number, onProgress?: (progress: AutoResolveProgress) => void): Promise<LiveTxResult> => {
    await assertReady();
    const chunk = await readContract().getFinalRevealChunk(gameId, chunkIndex);
    const handles = Array.from(chunk.handles as string[]) as Handle[];
    onProgress?.({ stage: "decrypting", operation: "finalReveal", attempt: chunkIndex + 1 });
    const proof = await fheClient.publicDecrypt(handles);
    onProgress?.({ stage: "resolving", operation: "finalReveal", attempt: chunkIndex + 1 });
    return sendContractCall("resolveFinalRevealChunk", "resolveFinalRevealChunk", [
      gameId,
      chunkIndex,
      BigInt(chunk.requestId),
      proof.abiEncodedClearValues,
      proof.decryptionProof,
    ]);
  };

  const resolveAllFinalRevealChunks = async (gameId: bigint, onProgress?: (progress: AutoResolveProgress) => void, onChunk?: () => Promise<void>): Promise<readonly LiveTxResult[]> => {
    const progress = await readFinalRevealState(gameId);
    const results: LiveTxResult[] = [];
    for (let chunkIndex = 0; chunkIndex < progress.chunkCount; chunkIndex += 1) {
      const chunk = await readContract().getFinalRevealChunk(gameId, chunkIndex);
      if (Boolean(chunk.verified)) continue;
      try { results.push(await resolveFinalRevealChunk(gameId, chunkIndex, onProgress)); }
      catch (error) {
        // Another client may have verified this exact chunk while our proof was in flight.
        const latest = await readContract().getFinalRevealChunk(gameId, chunkIndex);
        if (!Boolean(latest.verified)) throw error;
      }
      await onChunk?.();
    }
    return results;
  };

  const resumePending = async (gameId: bigint, onProgress?: (progress: AutoResolveProgress) => void, maxAttempts = 12, operation = "resumePending"): Promise<readonly LiveTxResult[]> => {
    const resolvedTxs: LiveTxResult[] = [];
    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      const state = await readContract().getGameState(gameId);
      const phaseIndex = Number(state.phase);
      if (phaseIndex !== 2 && phaseIndex !== 6 && phaseIndex !== 9) {
        onProgress?.({ stage: "done", operation });
        return resolvedTxs;
      }
      const pending = await readPendingDisclosure(gameId);
      onProgress?.({
        stage: "decrypting",
        operation,
        pendingKind: pending.kind,
        attempt,
      });
      const proof = await fheClient.publicDecrypt(pending.handles);
      const latest = await readContract().getGameState(gameId);
      if (![2, 6, 9].includes(Number(latest.phase))) continue;
      const current = await readPendingDisclosure(gameId);
      if (current.requestId !== pending.requestId || current.kind !== pending.kind) continue;
      onProgress?.({
        stage: "resolving",
        operation,
        pendingKind: pending.kind,
        attempt,
      });
      if (phaseIndex === 2) {
        resolvedTxs.push(
          await sendContractCall("resolveStarter", "resolveStarter", [
            gameId,
            proof.abiEncodedClearValues,
            proof.decryptionProof,
          ]),
        );
      } else {
        const gasOp: LiveGasOperation = pending.kind === 10 ? "resolveDisclosureSnap" : "resolveDisclosure";
        resolvedTxs.push(
          await sendContractCall("resolveDisclosure", gasOp, [
            gameId,
            proof.abiEncodedClearValues,
            proof.decryptionProof,
          ]),
        );
      }
    }
    throw new Error("Pending operation needs another confirmed refresh before retrying.");
  };

  const executeWithAutoResolve = async (
    gameId: bigint,
    operation: string,
    runAction: () => Promise<LiveTxResult>,
    onProgress?: (progress: AutoResolveProgress) => void,
    maxAttempts = 12,
  ): Promise<{ readonly actionTx: LiveTxResult; readonly resolvedTxs: readonly LiveTxResult[] }> => {
    try {
      onProgress?.({ stage: "sent", operation });
      const actionTx = await runAction();
      onProgress?.({ stage: "confirming", operation, txHash: actionTx.txHash });
      const resolvedTxs = await resumePending(gameId, onProgress, maxAttempts, operation);
      return { actionTx, resolvedTxs };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      onProgress?.({ stage: "failed", operation, error: message });
      throw error;
    }
  };

  return {
    gameAddress,
    readLobbyState,
    readSeatFundingStatus,
    readPendingDisclosure,
    readFinalRevealState,
    createGame,
    joinGame,
    confirmFunding,
    startGame,
    leaveLobby,
    claimRefund,
    claimPayout,
    dealBatch,
    resolveStarter,
    markReady,
    drawCard,
    discardCard,
    replaceCard,
    resolveDisclosure,
    peekOwnCard,
    peekOpponentCard,
    blindSwap,
    queenPeek,
    queenSwap,
    skipPower,
    snapOwnCard,
    snapOpponentCard,
    transferSnappedCard,
    resolveSnapTransferTimeout,
    callCabo,
    continueAfterSnapWindow,
    endTurn,
    abandonGame,
    submitExpiredTimeout,
    resolveFinalRevealChunk,
    resolveAllFinalRevealChunks,
    executeWithAutoResolve,
    resumePending,
  };
}

/** The application exposes only this capability set while H1 mandatory funding remains.
 * No signer, transaction method, public decryption or economic action is returned. */
export function createLiveReadAdapter(provider: Provider) {
  const address = readLiveConfig({}).gameAddress!;
  return { gameAddress: address, readGameState: (gameId: bigint) => readConfirmedGame(provider, address, gameId) };
}
