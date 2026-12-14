import type { ConfirmedGame, Handle } from "@/lib/web3/contracts";
import { cardFromId } from "@/game/cards";
import { PHASE_LABELS, type GameView, type Phase } from "@/game/types";

const CLOCK_INDEX: Partial<Record<Phase, number>> = {
  INITIAL_PEEK: 0, AWAITING_DRAW: 1, AWAITING_DECISION: 1, CARD_POWER: 1,
  NORMAL_SNAP: 2, CABO_DECISION: 3, AWAITING_SNAP_TRANSFER: 4, FINAL_SNAP: 5,
};
export function liveDuration(game: ConfirmedGame): number {
  const index = CLOCK_INDEX[game.phase];
  return index === undefined ? 0 : game.durations[index];
}
/** Smooth rendering only; transaction eligibility must always re-read a block. */
export function liveSecondsRemaining(game: ConfirmedGame, elapsedSeconds = 0): number {
  return game.deadline > 0n ? Math.max(0, Math.ceil(Number(game.deadline) - game.blockTimestamp - Math.max(0, elapsedSeconds))) : 0;
}
/** Limit this read-only UI to the initial, rule-authorized bottom two. No owner-wide decrypt. */
export function initialPeekHandles(game: ConfirmedGame, wallet: string): Handle[] {
  if (game.phase !== "INITIAL_PEEK") return [];
  return game.seats.find(seat => seat.wallet.toLowerCase() === wallet.toLowerCase())?.slots
    .filter(slot => slot.occupied && (slot.slot === 2 || slot.slot === 3))
    .map(slot => slot.handle) ?? [];
}
export function projectLiveGame(game: ConfirmedGame, wallet?: string, privateCards: ReadonlyMap<Handle, bigint> = new Map(), interactive = false): GameView {
  const viewer = game.seats.find(seat => seat.wallet.toLowerCase() === wallet?.toLowerCase())?.seat;
  const permitted = new Set(!interactive && wallet ? initialPeekHandles(game, wallet) : []);
  if (interactive && wallet && game.liveContext?.viewer?.toLowerCase() === wallet.toLowerCase()) {
    for (const seat of game.seats) for (const slot of seat.slots) {
      if (slot.occupied && game.liveContext?.visibleAuthorizations?.some(grant => grant.handle === slot.handle && grant.instanceId === String(slot.instanceId))) permitted.add(slot.handle);
    }
  }
  const pending = Boolean(game.pendingResolution);
  return {
    mode: "live", gameId: game.gameId.toString(), phase: game.phase,
    title: PHASE_LABELS[game.phase], instruction: interactive ? "Select a current action. Every move confirms on Sepolia; private views require wallet authorization." : "Read-only Sepolia game. Gameplay requires a free-to-play contract deployment.",
    preset: game.preset, maxPlayers: game.maxPlayers, creator: game.creator,
    blockNumber: game.blockNumber, blockTimestamp: game.blockTimestamp,
    deadline: game.deadline, recoveryDeadline: game.recoveryDeadline,
    pendingResolution: game.pendingResolution,
    players: game.seats.map(seat => ({
      seat: seat.seat, name: seat.seat === viewer ? "You" : `Seat ${seat.seat + 1}`,
      wallet: seat.wallet, ready: seat.ready,
      slots: seat.slots.map(slot => {
        const revealed = game.revealedCards?.find(card => card.seat === seat.seat && card.slot === slot.slot && card.instanceId === slot.instanceId.toString());
        const value = permitted.has(slot.handle) ? privateCards.get(slot.handle) : undefined;
        return { slot: slot.slot, occupied: slot.occupied, instanceId: slot.instanceId.toString(),
          card: revealed ? { visibility: "public" as const, identity: cardFromId(revealed.cardId) }
            : value !== undefined ? { visibility: "private" as const, identity: cardFromId(Number(value)) }
            : { visibility: "hidden" as const } };
      }),
    })),
    // Anchor spectators at an occupied seat for the existing responsive table; never label it "you".
    viewer: viewer ?? game.seats[0]?.seat ?? 0, spectator: viewer === undefined,
    activeSeat: game.activeSeat, duration: liveDuration(game), remaining: liveSecondsRemaining(game),
    paused: pending || !liveDuration(game),
    status: pending ? "disclosure" : game.phase === "FINAL_REVEAL" ? "final-reveal" : "synchronized",
    discard: game.discardCardId === null ? null : cardFromId(game.discardCardId), discardVersion: Number(game.discardVersion),
    drawn: interactive && game.drawnCard && game.seats.some(seat => seat.seat === game.activeSeat && seat.wallet.toLowerCase() === wallet?.toLowerCase()) ? (privateCards.has(game.drawnCard.handle) ? { visibility: "private", identity: cardFromId(Number(privateCards.get(game.drawnCard.handle))) } : { visibility: "hidden" }) : null, actions: [], activity: [`Confirmed Sepolia block ${game.blockNumber}`],
    ...(game.caboCalled ? { caboCaller: game.caboCallerSeat, finalTurns: game.finalTurnsRemaining } : {}),
    ...(game.revealProgress ? { revealProgress: { verified: game.revealProgress.verified, total: game.revealProgress.total } } : {}),
    ...(game.results ? { results: game.results } : {}),
  };
}
