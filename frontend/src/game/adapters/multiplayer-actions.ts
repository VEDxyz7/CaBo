import type { ConfirmedGame } from "@/lib/web3/contracts";
import type { Selection } from "@/game/types";
export type MultiplayerAction = "funding" | "leave" | "claim" | "refund" | "join" | "start" | "deal" | "ready" | "draw" | "discard" | "replace" | "peek-own" | "peek-opponent" | "blind-swap" | "queen-peek" | "queen-swap" | "skip" | "snap" | "transfer" | "cabo" | "continue" | "resume" | "reveal" | "timeout";
export interface MultiplayerChoice { id: MultiplayerAction; label: string; targets?: number }
export function viewerSeat(game: ConfirmedGame, wallet: string) { return game.seats.find(seat => seat.wallet.toLowerCase() === wallet.toLowerCase()); }
/** Finalization allocates mock tokens; only mined PayoutClaimed events establish payment. */
export function mockTokenSettlement(game: ConfirmedGame, wallet: string) {
  if (game.phase !== "FINISHED" || !game.results || (game.stake ?? 0n) <= 0n) return null;
  const ownSeat = viewerSeat(game, wallet)?.seat;
  const claims = game.liveContext?.claimedSeats;
  const payouts = game.results.filter(result => result.winner).map(result => ({
    seat: result.seat,
    amount: game.demoPayouts?.find(payout => payout.seat === result.seat)?.amount,
    status: claims === undefined ? "unknown" as const : claims.includes(result.seat) ? "claimed" as const : "available" as const,
  }));
  return { payouts, own: payouts.find(payout => payout.seat === ownSeat), complete: payouts.length > 0 && payouts.every(payout => payout.status === "claimed") };
}
export function timeoutEligible(game: ConfirmedGame): boolean {
  const now = BigInt(game.blockTimestamp);
  return (["INITIAL_PEEK", "AWAITING_DRAW", "AWAITING_DECISION", "CARD_POWER", "NORMAL_SNAP", "AWAITING_SNAP_TRANSFER", "CABO_DECISION", "FINAL_SNAP"].includes(game.phase) && game.deadline > 0n && now >= game.deadline)
    || (["STARTER_PENDING", "PENDING_DISCLOSURE", "SNAP_VALIDATION"].includes(game.phase) && game.recoveryDeadline > 0n && now >= game.recoveryDeadline);
}
/** Presentation eligibility only. A fresh read and the contract still authorize every submission. */
export function multiplayerChoices(game: ConfirmedGame, wallet: string): MultiplayerChoice[] {
  const player = viewerSeat(game, wallet), ownTurn = player?.seat === game.activeSeat;
  if (game.phase === "FINISHED") return mockTokenSettlement(game, wallet)?.own?.status === "available" ? [{ id: "claim", label: "Claim demo tokens" }] : [];
  if (game.phase === "ABANDONED") return player && [1, 2, 3].includes(player.fundingStatus ?? 0) ? [{ id: "refund", label: "Return funded demo tokens" }] : [];
  if (timeoutEligible(game)) return [{ id: "timeout", label: "Resolve expired phase" }];
  if (game.pendingResolution) return [{ id: "resume", label: "Resume FHE resolution" }];
  if (game.phase === "FINAL_REVEAL") return [{ id: "reveal", label: "Resolve remaining reveal chunks" }];
  if (game.phase === "LOBBY") return [
    ...(game.seats.some(seat => seat.fundingStatus === 1) ? [{ id: "funding" as const, label: "Confirm pending test-token funding" }] : []),
    ...(player && (game.stake ?? 0n) > 0n ? [{ id: "leave" as const, label: "Leave lobby · return demo tokens" }] : []),
    ...(!player && game.seats.length < game.maxPlayers ? [{ id: "join" as const, label: "Join game" }] : []),
    ...(game.creator.toLowerCase() === wallet.toLowerCase() && game.seats.length >= 2 && ((game.stake ?? 0n) === 0n || game.seats.every(seat => seat.fundingStatus === 2)) ? [{ id: "start" as const, label: "Start game" }] : []),
  ];
  if (game.phase === "DEALING") return [{ id: "deal", label: "Continue encrypted deal" }];
  if (!player) return [];
  switch (game.phase) {
    case "INITIAL_PEEK": return player.ready ? [] : [{ id: "ready", label: "Ready · hide my cards" }];
    case "AWAITING_DRAW": return ownTurn ? [{ id: "draw", label: "Draw a card" }] : [];
    case "AWAITING_DECISION": return ownTurn ? [{ id: "discard", label: "Discard drawn card" }, ...(player.slots.some(s => s.occupied) ? [{ id: "replace" as const, label: "Replace selected card", targets: 1 }] : [])] : [];
    case "CARD_POWER": {
      if (!ownTurn) return [];
      const power = game.currentPower;
      return [
        ...(power === 7 || power === 8 ? [{ id: "peek-own" as const, label: "Peek at your selected card", targets: 1 }] : []),
        ...(power === 9 || power === 10 ? [{ id: "peek-opponent" as const, label: "Peek at opponent’s selected card", targets: 1 }] : []),
        ...(power === 11 ? [{ id: "blind-swap" as const, label: "Blind swap selected pair", targets: 2 }] : []),
        ...(power === 12 ? [game.liveContext?.queenPairReady ? { id: "queen-swap" as const, label: "Swap the Queen pair" } : { id: "queen-peek" as const, label: "Peek at selected Queen pair", targets: 2 }] : []),
        { id: "skip", label: game.liveContext?.queenPairReady ? "Keep the Queen pair" : "Skip power" },
      ];
    }
    case "NORMAL_SNAP": case "FINAL_SNAP": return game.discardCardId === null ? [] : [{ id: "snap", label: "Snap selected card", targets: 1 }];
    case "AWAITING_SNAP_TRANSFER": return game.liveContext?.transferSeat === player.seat ? [{ id: "transfer", label: "Transfer selected card", targets: 1 }] : [];
    case "CABO_DECISION": return ownTurn ? [...(!game.caboCalled ? [{ id: "cabo" as const, label: "Call CABO" }] : []), { id: "continue", label: "Continue to next turn" }] : [];
    default: return [];
  }
}
export function validTargets(game: ConfirmedGame, wallet: string, action: MultiplayerChoice, selections: readonly Selection[]): string[][] {
  const player = viewerSeat(game, wallet);
  if (!player || !action.targets) return [];
  const slots = game.seats.flatMap(seat => seat.slots.filter(s => s.occupied).map(slot => ({ seat: seat.seat, slot: slot.slot, instanceId: String(slot.instanceId) })));
  const groups: string[][] = [];
  for (let index = 0; index < action.targets; index++) {
    groups.push(slots.filter(target => {
      if (["replace", "peek-own", "transfer"].includes(action.id) && target.seat !== player.seat) return false;
      if (action.id === "peek-opponent" && target.seat === player.seat) return false;
      if (action.id === "snap" && target.seat !== player.seat && !player.slots.some(s => s.occupied)) return false;
      if (index === 1 && selections[0]?.seat === target.seat) return false;
      return true;
    }).map(target => `${target.seat}:${target.slot}`));
  }
  return groups;
}
export function assertAction(game: ConfirmedGame, wallet: string, id: MultiplayerAction, selections: readonly Selection[]) {
  const choice = multiplayerChoices(game, wallet).find(item => item.id === id);
  if (!choice || selections.length !== (choice.targets ?? 0)) throw new Error("The game advanced. Refresh and select a current action.");
  const groups = validTargets(game, wallet, choice, selections);
  selections.forEach((selection, index) => {
    const slot = game.seats.find(seat => seat.seat === selection.seat)?.slots.find(slot => slot.slot === selection.slot);
    if (!groups[index]?.includes(`${selection.seat}:${selection.slot}`) || !slot?.occupied || String(slot.instanceId) !== selection.instanceId) throw new Error("Selected card changed. Select it again from confirmed state.");
  });
}
