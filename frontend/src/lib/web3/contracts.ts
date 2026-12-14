import { Contract, Interface, JsonRpcProvider, ZeroAddress, type Provider } from "ethers";
import exported from "./abi/cabo-game.json";
import { PHASES, type Phase, type ResultView } from "@/game/types";
import { assertSepoliaChainId } from "./wallet";
export const gameAbi = exported.abi;
export const gameInterface = new Interface(gameAbi);
export type Handle = `0x${string}`;
export interface ConfirmedSlot { slot: number; handle: Handle; instanceId: bigint; occupied: boolean }
export interface ConfirmedGame {
  mode: "live"; gameId: bigint; blockNumber: number; blockTimestamp: number; phase: Phase;
  stake?: bigint;
  demoPayouts?: { seat: number; amount: bigint }[];
  creator: string; preset: number; maxPlayers: number; lastProgressAt: bigint;
  pendingResolution?: { kind: number; requestId: bigint };
  revealProgress?: { verified: number; total: number; finalized: boolean };
  results?: ResultView[];
  revealedCards?: { seat: number; slot: number; instanceId: string; cardId: number }[];
  drawnCard?: ConfirmedSlot;
  liveContext?: {
    viewer?: string;
    claimedSeats?: number[];
    authorizations: { handle: Handle; instanceId: string }[];
    visibleAuthorizations?: { handle: Handle; instanceId: string }[];
    queenPairReady: boolean;
    transferSeat?: number;
  };
  activeSeat: number; deadline: bigint; recoveryDeadline: bigint; discardVersion: bigint;
  discardCardId: number | null; currentPower: number;
  seats: { seat: number; wallet: string; ready: boolean; fundingStatus?: number; slots: ConfirmedSlot[] }[];
  durations: number[]; caboCalled: boolean; caboCallerSeat: number; finalTurnsRemaining: number;
}
/** ABI-backed read model. A single mined block anchors every call; no fixture data is used. */
export async function readConfirmedGame(provider: Provider, address: string, gameId: bigint, viewer?: string): Promise<ConfirmedGame> {
  assertSepoliaChainId((await provider.getNetwork()).chainId);
  const block = await provider.getBlock("latest");
  if (!block) throw new Error("No confirmed block is available.");
  if (await provider.getCode(address, block.number) === "0x") throw new Error("No contract code at the configured address.");
  const contract = new Contract(address, gameAbi, provider);
  const at = { blockTag: block.number };
  const [state, order, durations, endgame] = await Promise.all([
    contract.getGameState(gameId, at), contract.getSeatOrder(gameId, at), contract.getDurations(gameId, at), contract.getEndgameState(gameId, at),
  ]);
  const phase = PHASES[Number(state.phase)];
  if (!phase) throw new Error("Unsupported contract phase.");
  // seatOrder is populated only at startGame; lobby reads must still show joined wallets.
  const seatValues = (order as bigint[]).length ? Array.from(order as bigint[]) : Array.from({ length: Number(state.maxPlayers) }, (_, seat) => BigInt(seat));
  const seatRows = await Promise.all(seatValues.map(async seatValue => {
    const seat = Number(seatValue);
    const seatState = await contract.getSeat(gameId, seat, at);
    if (String(seatState.wallet) === ZeroAddress) return null;
    const [hand, ready] = await Promise.all([contract.getPlayerHand(gameId, seat, at), contract.ready(gameId, seat, at)]);
    return { seat, wallet: String(seatState.wallet), fundingStatus: Number(seatState.status), ready: Boolean(ready), slots: Array.from(hand as { card: Handle; instanceId: bigint; occupied: boolean }[], (slot, index) => ({ slot: index, handle: slot.card, instanceId: slot.instanceId, occupied: slot.occupied })) };
  }));
  const seats = seatRows.filter((seat): seat is NonNullable<typeof seat> => seat !== null);
  const metadata: Pick<ConfirmedGame, "pendingResolution" | "revealProgress" | "results" | "revealedCards" | "demoPayouts"> = {};
  if (["STARTER_PENDING", "PENDING_DISCLOSURE", "SNAP_VALIDATION"].includes(phase)) {
    const pending = await contract.getPendingDisclosure(gameId, at);
    metadata.pendingResolution = { kind: Number(pending.kind), requestId: BigInt(pending.requestId) };
  }
  if (phase === "FINAL_REVEAL" || phase === "FINISHED") {
    const progress = await contract.getFinalRevealProgress(gameId, at);
    metadata.revealProgress = { verified: Number(progress.verifiedChunkCount), total: Number(progress.chunkCount), finalized: Boolean(progress.finalized) };
    // Never derive scores locally or show incomplete results, including four-player reveals.
    if (progress.finalized && phase === "FINISHED") {
      const raw = await contract.getFinalRevealResults(gameId, at);
      metadata.demoPayouts = seats.map(({ seat }) => ({ seat, amount: BigInt(raw[3][seat]) }));
      metadata.results = seats.map(({ seat }) => ({ seat, score: Number(raw[0][seat]), rank: Number(raw[1][seat]), winner: Boolean(raw[2][seat]) }));
      metadata.revealedCards = await Promise.all(Array.from({ length: Number(progress.cardCount) }, async (_, index) => {
        const card = await contract.getRevealedCard(gameId, index, at);
        return { seat: Number(card.seat), slot: Number(card.slot), instanceId: String(card.instanceId), cardId: Number(card.cardId) };
      }));
    }
  }
  let drawnCard: ConfirmedSlot | undefined;
  if (viewer && phase === "AWAITING_DECISION" && seats.some(seat => seat.seat === Number(state.activeSeat) && seat.wallet.toLowerCase() === viewer.toLowerCase())) {
    const drawn = await contract.getDrawnCard(gameId, { ...at, from: viewer });
    drawnCard = { slot: 255, handle: String(drawn.card ?? drawn[0]) as Handle, instanceId: BigInt(drawn.instanceId), occupied: true };
  }
  return { mode: "live", stake: BigInt(state.stakeAmount), ...(drawnCard ? { drawnCard } : {}), creator: String(state.creator), preset: Number(state.preset), maxPlayers: Number(state.maxPlayers), lastProgressAt: BigInt(state.lastProgressAt), ...metadata, gameId, blockNumber: block.number, blockTimestamp: block.timestamp, phase, activeSeat: Number(state.activeSeat), deadline: state.deadline, recoveryDeadline: state.recoveryDeadline, discardVersion: state.discardVersion, discardCardId: state.hasDiscard ? Number(state.discardCardId) : null, currentPower: Number(state.currentPower), seats, durations: Array.from(durations as bigint[], Number), caboCalled: Boolean(endgame.caboCalled), caboCallerSeat: Number(endgame.caboCallerSeat), finalTurnsRemaining: Number(endgame.finalTurnsRemaining) };
}
export function createReadProvider(rpcUrl: string): JsonRpcProvider { return new JsonRpcProvider(rpcUrl, undefined, { batchMaxCount: 1 }); }
/** Callers also poll/refresh: several source transitions have no dedicated event. */
export async function subscribeGameEvents(provider: Provider, address: string, gameId: bigint, refresh: () => void): Promise<() => Promise<void>> {
  const filter = { address };
  const listener = (log: { topics: readonly string[]; data: string }) => {
    try { const event = gameInterface.parseLog({ topics: [...log.topics], data: log.data }); if (event?.args.gameId === gameId) refresh(); } catch { /* Ignore unknown logs, never infer an outcome. */ }
  };
  await provider.on(filter, listener);
  return () => provider.off(filter, listener).then(() => undefined);
}
export type GameplayOperation =
  | { name: "drawCard" | "discardCard" | "markReady" | "beginPlay" | "skipPower" | "queenSwap" | "callCabo" | "continueAfterSnapWindow" | "resolveTimeout"; args: readonly [bigint] }
  | { name: "replaceCard" | "peekOwnCard" | "transferSnappedCard"; args: readonly [bigint, number, number] }
  | { name: "peekOpponentCard"; args: readonly [bigint, number, number, number] }
  | { name: "snap"; args: readonly [bigint, number, number, number, number] }
  | { name: "blindSwap" | "queenPeek"; args: readonly [bigint, number, number, number, number, number, number] }
  | { name: "resolveDisclosure" | "resolveStarter" | "resolveSnapTransferTimeout"; args: readonly [bigint, Handle, Handle] }
  | { name: "resolveFinalRevealChunk"; args: readonly [bigint, number, bigint, Handle, Handle] };
/** Encoding is useful for joint interface tests; this function never submits a transaction. */
export function encodeGameplayOperation(operation: GameplayOperation): string { return gameInterface.encodeFunctionData(operation.name, operation.args); }
