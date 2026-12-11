import type { CardIdentity } from "../types";
import type { BotObservation, ObservedSlot, PracticeAction, PracticeState, RandomInt, Target } from "./types";

const EXPECTED_UNKNOWN = 334 / 52;
const value = (card?: CardIdentity) => !card ? EXPECTED_UNKNOWN : card.rank === "K" ? ["hearts", "diamonds"].includes(card.suit) ? -2 : 13 : ({ A: 1, J: 11, Q: 12 } as Record<string, number>)[card.rank] ?? Number(card.rank);
const target = (slot: ObservedSlot): Target => ({ seat: slot.seat, slot: slot.slot, instanceId: slot.instanceId });
const SETTINGS = {
  easy: { memory: 4, retained: 3, mistake: 13, threshold: 13 },
  medium: { memory: 14, retained: 10, mistake: 5, threshold: 16 },
  hard: { memory: Infinity, retained: Infinity, mistake: 1, threshold: 18 },
} as const;

/** The projection is the only bridge from local authority to bot policy. */
export function observeBot(state: PracticeState, seat: number): BotObservation {
  const player = state.players[seat]; const settings = SETTINGS[state.config.difficulty];
  const retained = Object.entries(player.knowledge).filter(([, m]) => state.turn - m.seenTurn <= settings.memory).sort((a, b) => b[1].seenTurn - a[1].seenTurn).slice(0, settings.retained);
  const remembered = new Map(retained);
  return {
    seat, difficulty: state.config.difficulty, phase: state.phase, activeSeat: state.activeSeat, ready: player.ready,
    slots: state.players.flatMap(p => p.slots.flatMap((card, slot) => {
      if (!card) return [];
      const memory = remembered.get(card.id);
      return [{ seat: p.seat, slot, instanceId: card.id, ...(memory ? { known: { ...memory.identity } } : {}) }];
    })),
    drawn: state.activeSeat === seat && state.drawn ? { ...state.drawn.identity } : null,
    discard: state.discards.at(-1) ? { ...state.discards.at(-1)!.identity } : null,
    version: state.discardVersion,
    power: state.activeSeat === seat && state.power ? structuredClone(state.power) : null,
    transferSnapper: state.transfer?.snapper ?? null, caboCaller: state.caboCaller,
    turn: state.turn, turnsTaken: player.turns, playerCount: state.players.length,
  };
}

/** Decisions depend ONLY on legitimate observations, never PracticeState. */
export function chooseBotAction(view: BotObservation, random: RandomInt): PracticeAction | null {
  const settings = SETTINGS[view.difficulty];
  const own = view.slots.filter(slot => slot.seat === view.seat);
  const opponents = view.slots.filter(slot => slot.seat !== view.seat);
  const highestOwnEstimate = own.length ? Math.max(...own.map(slot => value(slot.known))) : 0;
  const worstFirst = (a: ObservedSlot, b: ObservedSlot) => value(b.known) - value(a.known);
  const chance = (percent: number) => random(100) < percent;
  if (view.phase === "INITIAL_PEEK") return view.ready ? null : { type: "ready" };
  if (view.phase === "AWAITING_SNAP_TRANSFER") {
    if (view.transferSnapper !== view.seat || own.length === 0) return null;
    return { type: "transfer", target: target([...own].sort(worstFirst)[chance(settings.mistake) ? random(own.length) : 0]) };
  }
  if (["NORMAL_SNAP", "FINAL_SNAP"].includes(view.phase)) {
    if (!view.discard) return null;
    // Keep known negative kings. Opponent snaps offload our worst card, but can
    // also help an opponent; hard bots compare that exchange before taking it.
    const candidates = view.slots.filter(slot => slot.known?.rank === view.discard!.rank && (slot.seat === view.seat ? value(slot.known) >= 0 : highestOwnEstimate > 0 && (view.difficulty !== "hard" || 2 * highestOwnEstimate > value(slot.known) + 1)));
    candidates.sort((a, b) => Number(b.seat === view.seat) - Number(a.seat === view.seat));
    const uncertain = view.slots.filter(slot => !slot.known && (slot.seat === view.seat || own.length > 0));
    const selected = candidates[0] ?? (uncertain.length && chance(settings.mistake / 2) ? uncertain[random(uncertain.length)] : undefined);
    return selected ? { type: "snap", target: target(selected), version: view.version } : null;
  }
  if (view.activeSeat !== view.seat) return null;
  switch (view.phase) {
    case "AWAITING_DRAW": return { type: "draw" };
    case "AWAITING_DECISION": {
      if (!view.drawn || own.length === 0) return { type: "discard" };
      const sorted = [...own].sort(worstFirst);
      const replace = chance(settings.mistake) ? own[random(own.length)] : sorted[0];
      const uncertaintyMargin = view.difficulty === "hard" && !replace.known ? 0.45 : 0;
      return value(view.drawn) < value(replace.known) - uncertaintyMargin ? { type: "replace", target: target(replace) } : { type: "discard" };
    }
    case "CARD_POWER": {
      if (!view.power) return null;
      if (view.power.stage === "peek") return { type: "finish-power" };
      if (view.power.stage === "queen") {
        const pair = view.power.targets.map(t => view.slots.find(s => s.instanceId === t.instanceId)!);
        const ownCard = pair.find(s => s.seat === view.seat);
        const other = pair.find(s => s.seat !== view.seat);
        const benefit = ownCard && other ? value(ownCard.known) - value(other.known) : 0;
        return { type: "finish-power", swap: chance(settings.mistake) ? benefit <= 0 : benefit > 0 };
      }
      const rank = view.power.rank;
      if (["7", "8", "9", "10"].includes(rank)) {
        const eligible = ["7", "8"].includes(rank) ? own : opponents;
        if (!eligible.length) return { type: "finish-power" };
        const unknown = eligible.filter(slot => !slot.known);
        const card = unknown.length ? unknown[random(unknown.length)] : eligible[random(eligible.length)];
        return { type: "power", targets: [target(card)] };
      }
      if (!own.length || !opponents.length) {
        // Empty-handed bots need no swap; all powers are optional.
        return { type: "finish-power" };
      }
      const worst = [...own].sort(worstFirst)[0];
      const bestOther = [...opponents].sort((a, b) => value(a.known) - value(b.known))[0];
      if (rank === "J" && value(worst.known) <= value(bestOther.known) && !chance(settings.mistake)) return { type: "finish-power" };
      const other = rank === "Q" && opponents.some(s => !s.known) ? opponents.filter(s => !s.known)[0] : bestOther;
      return { type: "power", targets: [target(worst), target(other)] };
    }
    case "CABO_DECISION": {
      if (view.caboCaller !== null) return { type: "continue" };
      const unknown = own.filter(slot => !slot.known).length;
      const estimate = own.reduce((sum, slot) => sum + value(slot.known), 0);
      const riskAdjusted = estimate + unknown * (view.difficulty === "hard" ? 1.1 : 0.3);
      // As a match ages, taking a calculated risk becomes preferable to waiting
      // indefinitely. This is AI strategy, not an engine turn cap or forced win.
      const willing = own.length === 0 || riskAdjusted <= settings.threshold || (view.turnsTaken > 5 && chance(Math.min(85, (view.turnsTaken - 5) * 12)));
      return { type: willing ? "call-cabo" : "continue" };
    }
    default: return null;
  }
}
