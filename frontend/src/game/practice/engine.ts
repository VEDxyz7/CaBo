import type { CardIdentity, ResultView, Suit } from "../types";
import { secureRandomInt } from "./random";
import type { CardInstance, PracticeAction, PracticeConfig, PracticeEvent, PracticePhase, PracticeState, RandomInt, Target } from "./types";

const RANKS = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];
const SUITS: Suit[] = ["spades", "clubs", "hearts", "diamonds"];
export const PRACTICE_CLOCKS = { INITIAL_PEEK: 15, ACTION: 40, NORMAL_SNAP: 15, CABO_DECISION: 5, AWAITING_SNAP_TRANSFER: 10, FINAL_SNAP: 60 } as const;
export class PracticeRuleError extends Error {}
function requireRule(condition: unknown, message: string): asserts condition { if (!condition) throw new PracticeRuleError(message); }
export function cardValue(card: CardIdentity): number {
  if (card.rank === "K") return card.suit === "hearts" || card.suit === "diamonds" ? -2 : 13;
  return ({ A: 1, J: 11, Q: 12 } as Record<string, number>)[card.rank] ?? Number(card.rank);
}
export function occupied(state: PracticeState, seat: number): Target[] {
  return state.players[seat].slots.flatMap((card, slot) => card ? [{ seat, slot, instanceId: card.id }] : []);
}
function makeCard(state: PracticeState, random: RandomInt): CardInstance {
  const identity = random(52);
  return { id: `${state.id}-c${state.nextCard++}`, identity: { rank: RANKS[identity % 13], suit: SUITS[Math.floor(identity / 13)] } };
}
function remember(state: PracticeState, seat: number, card: CardInstance) {
  state.players[seat].knowledge[card.id] = { identity: { ...card.identity }, seenTurn: state.turn };
}
function log(state: PracticeState, text: string, kind: PracticeEvent["kind"] = "info", seats: number[] = [], instances: string[] = []) {
  state.events.push({ id: (state.events.at(-1)?.id ?? 0) + 1, text, kind, seats, instances });
  // Bound presentation history; never cap cards or drop penalties.
  if (state.events.length > 160) state.events.shift();
}
function targetCard(state: PracticeState, target: Target): CardInstance {
  const card = state.players[target.seat]?.slots[target.slot];
  requireRule(card && card.id === target.instanceId, "That slot changed. Select the current occupied card.");
  return card;
}
function setPhase(state: PracticeState, phase: PracticePhase, now: number, seconds?: number, actor = state.activeSeat) {
  state.phase = phase; state.phaseStartedAt = now;
  state.deadline = seconds === undefined || (state.config.timers === "casual" && !state.players[actor].bot && ["INITIAL_PEEK", "AWAITING_DRAW", "AWAITING_DECISION", "CARD_POWER", "CABO_DECISION", "AWAITING_SNAP_TRANSFER"].includes(phase)) ? null : now + seconds * 1000;
}
function startTurn(state: PracticeState, now: number) {
  state.turn++; state.players[state.activeSeat].turns++; state.power = null;
  setPhase(state, "AWAITING_DRAW", now, PRACTICE_CLOCKS.ACTION);
  state.actionDeadline = state.deadline;
  const name = state.players[state.activeSeat].name;
  log(state, `${name === "You" ? "Your" : `${name}'s`} turn${state.caboCaller !== null ? " · final turn" : ""}.`, "turn", [state.activeSeat]);
}
function startSnaps(state: PracticeState, now: number, final = false) {
  state.power = null; state.actionDeadline = null; state.windowId++;
  setPhase(state, final ? "FINAL_SNAP" : "NORMAL_SNAP", now, final ? PRACTICE_CLOCKS.FINAL_SNAP : PRACTICE_CLOCKS.NORMAL_SNAP);
  log(state, final ? "Final snap window · one last chance for everyone." : "Snap window open. Match the public discard rank.");
}
function advanceTurn(state: PracticeState, now: number) {
  state.drawn = null; state.power = null;
  if (state.caboCaller !== null) {
    const next = state.finalQueue.shift();
    if (next === undefined) { startSnaps(state, now, true); return; }
    state.activeSeat = next;
  } else state.activeSeat = (state.activeSeat + 1) % state.players.length;
  startTurn(state, now);
}
function publicDiscard(state: PracticeState, card: CardInstance) {
  state.discards.push(card); state.discardVersion++;
  // Keep the full discard history as card locations: no recycling, each instance occurs once.
}
function discardDraw(state: PracticeState, now: number, allowPower: boolean) {
  const card = state.drawn!; state.drawn = null; publicDiscard(state, card);
  log(state, `${state.players[state.activeSeat].name} discarded ${describeCard(card.identity)}.`, "discard", [state.activeSeat], [card.id]);
  if (allowPower && ["7", "8", "9", "10", "J", "Q"].includes(card.identity.rank)) {
    state.power = { rank: card.identity.rank, stage: "select", targets: [] };
    state.phase = "CARD_POWER"; state.deadline = state.actionDeadline;
  } else startSnaps(state, now);
}
function penalty(state: PracticeState, seat: number, random: RandomInt) {
  const slots = state.players[seat].slots;
  for (let i = 0; i < 2; i++) {
    const card = makeCard(state, random); const hole = slots.indexOf(null);
    if (hole >= 0) slots[hole] = card; else slots.push(card);
    state.events.at(-1)?.instances.push(card.id);
  }
}
function swapCards(state: PracticeState, targets: Target[]) {
  const [a, b] = targets; const first = targetCard(state, a); const second = targetCard(state, b);
  state.players[a.seat].slots[a.slot] = second; state.players[b.seat].slots[b.slot] = first;
  log(state, `${state.players[a.seat].name} slot ${a.slot + 1} ↔ ${state.players[b.seat].name} slot ${b.slot + 1}. Cards moved face down.`, "swap", [a.seat, b.seat], [first.id, second.id]);
  // Instance-bound memories move with observed cards; no new recipient knowledge.
}
function finishTransfer(state: PracticeState, source: Target, now: number) {
  const transfer = state.transfer!; const card = targetCard(state, source);
  requireRule(source.seat === transfer.snapper, "Choose one of your own occupied cards.");
  requireRule(state.players[transfer.destination.seat].slots[transfer.destination.slot] === null, "Reserved destination is no longer empty.");
  state.players[source.seat].slots[source.slot] = null;
  state.players[transfer.destination.seat].slots[transfer.destination.slot] = card;
  log(state, `${state.players[source.seat].name} transferred slot ${source.slot + 1} to ${state.players[transfer.destination.seat].name} slot ${transfer.destination.slot + 1}.`, "transfer", [source.seat, transfer.destination.seat], [card.id]);
  state.phase = transfer.resume; state.phaseStartedAt = now; state.deadline = now + transfer.remainingMs; state.transfer = null;
}
export function scoreGame(state: PracticeState): ResultView[] {
  const totals = state.players.map(player => player.slots.reduce((sum, card) => sum + (card ? cardValue(card.identity) : 0), 0));
  const lowest = Math.min(...totals);
  return totals.map((score, seat) => ({ seat, score, rank: 1 + totals.filter(total => total < score).length, winner: score === lowest }));
}
function beginReveal(state: PracticeState, now: number) {
  state.revealed = 0; setPhase(state, "FINAL_REVEAL", now, 0.65);
  log(state, "All play is complete. Revealing the remaining cards…", "reveal");
}
export function describeCard(card: CardIdentity): string {
  return `${card.rank}${({ spades: "♠", clubs: "♣", hearts: "♥", diamonds: "♦" })[card.suit]}`;
}
export function createPracticeGame(config: PracticeConfig, now = Date.now(), random: RandomInt = secureRandomInt): PracticeState {
  requireRule([1, 2, 3].includes(config.bots), "Choose one, two or three bots.");
  requireRule(["easy", "medium", "hard"].includes(config.difficulty) && ["casual", "standard"].includes(config.timers), "Invalid practice configuration.");
  const state: PracticeState = {
    mode: "practice", id: `LOCAL-${random(0x1000000).toString(16).padStart(6, "0")}`, config: { ...config, name: config.name.trim().slice(0, 24) || "You" },
    revision: 0, nextCard: 0, players: [], activeSeat: 0, starter: 0, turn: 0,
    phase: "INITIAL_PEEK", phaseStartedAt: now, deadline: null, actionDeadline: null,
    drawn: null, discards: [], discardVersion: 0, power: null, transfer: null, caboCaller: null, finalQueue: [], windowId: 0,
    revealed: 0, results: null, events: [],
  };
  state.players = Array.from({ length: config.bots + 1 }, (_, seat) => ({ seat, name: seat === 0 ? state.config.name : ["", "Sage", "Jules", "Rio"][seat], bot: seat !== 0, ready: false, turns: 0, slots: Array.from({ length: 4 }, () => makeCard(state, random)), knowledge: {} }));
  state.starter = random(state.players.length); state.activeSeat = state.starter;
  for (const player of state.players) for (const card of player.slots.slice(2)) remember(state, player.seat, card!);
  // Casual initial peek waits for the human, irrespective of the random starter.
  setPhase(state, "INITIAL_PEEK", now, PRACTICE_CLOCKS.INITIAL_PEEK, 0);
  log(state, `New match · ${state.players.length} players. ${state.players[state.starter].name} starts after the private peek.`, "info");
  return state;
}

/** Local practice authority only. Never imported by the blockchain adapter. */
export function applyPracticeAction(current: PracticeState, actor: number, action: PracticeAction, now = Date.now(), random: RandomInt = secureRandomInt): PracticeState {
  requireRule(Boolean(current.players[actor]), "Unknown player.");
  requireRule(current.phase !== "FINISHED" && current.phase !== "FINAL_REVEAL", "Gameplay has ended.");
  requireRule(current.deadline === null || now < current.deadline, "The clock expired. Resolve the timeout first.");
  const state = structuredClone(current); const player = state.players[actor];
  const active = () => requireRule(actor === state.activeSeat, "It is another player's turn.");
  const phase = (...phases: PracticePhase[]) => requireRule(phases.includes(state.phase), "That action is not available in this phase.");
  switch (action.type) {
    case "ready":
      phase("INITIAL_PEEK"); requireRule(!player.ready, "Already ready."); player.ready = true;
      if (state.players.every(p => p.ready)) startTurn(state, now);
      break;
    case "draw":
      active(); phase("AWAITING_DRAW"); state.drawn = makeCard(state, random); remember(state, actor, state.drawn);
      state.phase = "AWAITING_DECISION";
      log(state, `${player.name} drew a private card.`, "draw", [actor]); break;
    case "discard": active(); phase("AWAITING_DECISION"); discardDraw(state, now, true); break;
    case "replace": {
      active(); phase("AWAITING_DECISION"); requireRule(action.target.seat === actor, "Replace an occupied card in your own hand.");
      const old = targetCard(state, action.target); const drawn = state.drawn!;
      player.slots[action.target.slot] = drawn; state.drawn = null; publicDiscard(state, old);
      log(state, `${player.name} replaced slot ${action.target.slot + 1}, discarding ${describeCard(old.identity)}.`, "discard", [actor], [drawn.id]);
      startSnaps(state, now); break;
    }
    case "power": {
      active(); phase("CARD_POWER"); requireRule(state.power?.stage === "select", "The power has already selected its targets.");
      const power = state.power; const needed = ["J", "Q"].includes(power.rank) ? 2 : 1;
      requireRule(action.targets.length === needed, `Select ${needed} occupied ${needed === 1 ? "card" : "cards"}.`);
      const cards = action.targets.map(target => targetCard(state, target));
      if (["7", "8"].includes(power.rank)) requireRule(action.targets[0].seat === actor, "Peek at your own card.");
      if (["9", "10"].includes(power.rank)) requireRule(action.targets[0].seat !== actor, "Peek at an opponent card.");
      if (needed === 2) requireRule(action.targets[0].seat !== action.targets[1].seat, "Choose cards belonging to different players.");
      power.targets = action.targets.map(t => ({ ...t }));
      if (power.rank === "J") { swapCards(state, power.targets); startSnaps(state, now); }
      else {
        cards.forEach(card => remember(state, actor, card)); power.stage = power.rank === "Q" ? "queen" : "peek";
        log(state, `${player.name} used a private ${power.rank === "Q" ? "two-card peek" : "peek"}.`, "power", [actor]);
      }
      break;
    }
    case "finish-power":
      active(); phase("CARD_POWER");
      if (action.swap) { requireRule(state.power?.rank === "Q" && state.power.stage === "queen", "Only the Queen's peeked pair can be swapped."); swapCards(state, state.power.targets); }
      startSnaps(state, now); break;
    case "snap": {
      phase("NORMAL_SNAP", "FINAL_SNAP");
      requireRule(action.version === state.discardVersion, "Stale discard. No penalty; choose again against the current target.");
      const discard = state.discards.at(-1); requireRule(discard, "There is no public discard to match.");
      const thrown = targetCard(state, action.target);
      const opponent = action.target.seat !== actor;
      requireRule(!opponent || occupied(state, actor).length > 0, "An empty hand cannot snap an opponent card.");
      const correct = thrown.identity.rank === discard.identity.rank;
      state.players[action.target.seat].slots[action.target.slot] = null; publicDiscard(state, thrown);
      log(state, `${player.name}: ${correct ? "correct" : "incorrect"} ${opponent ? "opponent" : "own"} snap · ${describeCard(thrown.identity)}${correct ? "" : " · two unseen penalties"}.`, correct ? "correct" : "incorrect", [actor, action.target.seat], [thrown.id]);
      if (!correct) penalty(state, actor, random);
      else if (opponent) {
        const resume = state.phase as "NORMAL_SNAP" | "FINAL_SNAP";
        const remainingMs = Math.max(0, (state.deadline ?? now) - now);
        state.transfer = { snapper: actor, destination: { ...action.target }, resume, remainingMs };
        setPhase(state, "AWAITING_SNAP_TRANSFER", now, PRACTICE_CLOCKS.AWAITING_SNAP_TRANSFER, actor);
      }
      break;
    }
    case "transfer":
      phase("AWAITING_SNAP_TRANSFER"); requireRule(state.transfer?.snapper === actor, "Only the successful snapper selects a source."); finishTransfer(state, action.target, now); break;
    case "call-cabo":
      active(); phase("CABO_DECISION"); requireRule(state.caboCaller === null, "CABO has already been called.");
      state.caboCaller = actor; state.finalQueue = Array.from({ length: state.players.length - 1 }, (_, offset) => (actor + offset + 1) % state.players.length);
      log(state, `${player.name} called CABO! Everyone else gets one final turn.`, "cabo", [actor]); advanceTurn(state, now); break;
    case "continue": active(); phase("CABO_DECISION"); advanceTurn(state, now); break;
    case "pass-snaps":
      phase("NORMAL_SNAP", "FINAL_SNAP"); requireRule(state.config.timers === "casual" && actor === 0, "Only casual practice can finish a snap window early.");
      requireRule(now - state.phaseStartedAt >= 1500, "Give the bots a moment to consider their snaps.");
      if (state.phase === "FINAL_SNAP") beginReveal(state, now); else setPhase(state, "CABO_DECISION", now, PRACTICE_CLOCKS.CABO_DECISION);
      break;
  }
  state.revision++; return state;
}

/** Automatic local timeout resolution; no blockchain transaction or proof is implied. */
export function tickPractice(current: PracticeState, now = Date.now(), random: RandomInt = secureRandomInt): PracticeState {
  if (current.deadline === null || now < current.deadline || current.phase === "FINISHED") return current;
  const state = structuredClone(current);
  switch (state.phase) {
    case "INITIAL_PEEK": state.players.forEach(p => { p.ready = true; }); startTurn(state, now); break;
    case "AWAITING_DRAW": log(state, `${state.players[state.activeSeat].name} missed the draw deadline · turn skipped.`); advanceTurn(state, now); break;
    case "AWAITING_DECISION": discardDraw(state, now, false); break;
    case "CARD_POWER": log(state, "Unused power skipped on timeout."); startSnaps(state, now); break;
    case "NORMAL_SNAP": setPhase(state, "CABO_DECISION", now, PRACTICE_CLOCKS.CABO_DECISION); break;
    case "CABO_DECISION": advanceTurn(state, now); break;
    case "AWAITING_SNAP_TRANSFER": {
      const sources = occupied(state, state.transfer!.snapper);
      finishTransfer(state, sources[random(sources.length)], now); break;
    }
    case "FINAL_SNAP": beginReveal(state, now); break;
    case "FINAL_REVEAL": {
      const total = state.players.reduce((count, p) => count + p.slots.filter(Boolean).length, 0);
      state.revealed = Math.min(total, state.revealed + 2);
      if (state.revealed === total) {
        state.results = scoreGame(state); state.phase = "FINISHED"; state.deadline = null;
        log(state, `${state.results.filter(r => r.winner).map(r => state.players[r.seat].name).join(" & ")} ${state.results.filter(r => r.winner).length > 1 ? "share the win" : "wins"}! Lowest score: ${Math.min(...state.results.map(r => r.score))}.`, "reveal");
      } else state.deadline = now + 650;
      break;
    }
  }
  state.revision++; return state;
}
