import { describe, expect, it, vi } from "vitest";
import { applyPracticeAction as apply, cardValue, createPracticeGame, occupied, scoreGame, tickPractice } from "@/game/practice/engine";
import { chooseBotAction, observeBot } from "@/game/practice/bots";
import { BotDriver } from "@/game/practice/driver";
import { projectPractice, practiceTargets } from "@/game/practice/projection";
import { secureRandomInt } from "@/game/practice/random";
import type { CardInstance, Difficulty, PracticeState, RandomInt, Target } from "@/game/practice/types";

export function seeded(seed: number): RandomInt {
  let word = seed >>> 0;
  return limit => { word = (Math.imul(word, 1664525) + 1013904223) >>> 0; return Math.floor((word / 0x100000000) * limit); };
}
function fresh(bots: 1 | 2 | 3 = 1, difficulty: Difficulty = "hard", timers: "casual" | "standard" = "casual") { return createPracticeGame({ bots, difficulty, timers, name: "Human" }, 0, seeded(17)); }
function acting(): PracticeState { const state = fresh(); state.players.forEach(p => { p.ready = true; }); state.activeSeat = 0; state.phase = "AWAITING_DRAW"; state.turn = 1; state.deadline = null; state.actionDeadline = null; return state; }
function snapState(rank = "5", bots: 1 | 2 | 3 = 1) { const state = fresh(bots); state.phase = "NORMAL_SNAP"; state.deadline = 15000; state.phaseStartedAt = 0; state.windowId = 1; state.discardVersion = 1; state.discards = [{ id: "public-discard", identity: { rank, suit: "clubs" } }]; return state; }
const target = (state: PracticeState, seat = 0, slot = 0): Target => ({ seat, slot, instanceId: state.players[seat].slots[slot]!.id });
const rig = (state: PracticeState, seat: number, slot: number, rank: string, suit: "spades" | "clubs" | "hearts" | "diamonds" = "clubs") => { state.players[seat].slots[slot]!.identity = { rank, suit }; };
function powerState(rank: string) { let state = acting(); state = apply(state, 0, { type: "draw" }, 1, seeded(8)); state.drawn!.identity = { rank, suit: "spades" }; return apply(state, 0, { type: "discard" }, 2); }
function invariant(state: PracticeState) {
  const cards = [...state.players.flatMap(p => p.slots.filter((c): c is CardInstance => Boolean(c))), ...state.discards, ...(state.drawn ? [state.drawn] : [])];
  expect(new Set(cards.map(card => card.id)).size).toBe(cards.length);
  expect(cards.length).toBe(state.nextCard);
  expect(state.activeSeat).toBeGreaterThanOrEqual(0); expect(state.activeSeat).toBeLessThan(state.players.length);
  for (const player of state.players) for (const memory of Object.values(player.knowledge)) expect(cardValue(memory.identity)).not.toBeNaN();
  if (state.phase === "AWAITING_SNAP_TRANSFER") { expect(state.transfer).not.toBeNull(); expect(state.players[state.transfer!.destination.seat].slots[state.transfer!.destination.slot]).toBeNull(); expect(occupied(state, state.transfer!.snapper).length).toBeGreaterThan(0); }
  if (["AWAITING_DECISION"].includes(state.phase)) expect(state.drawn).not.toBeNull();
  if (state.phase !== "AWAITING_DECISION") expect(state.drawn).toBeNull();
}

describe("practice setup, sampling and visibility", () => {
  it.each([1, 2, 3] as const)("deals four unique instances per seat with %i bots, permits repeated identities and picks a random starter", bots => {
    const state = fresh(bots); expect(state.players).toHaveLength(bots + 1); invariant(state);
    expect(state.players.every(p => p.slots.length === 4)).toBe(true);
    const constant = createPracticeGame({ bots, difficulty: "easy", timers: "casual", name: "" }, 0, () => 0);
    expect(new Set(constant.players.flatMap(p => p.slots.map(c => c!.identity.rank))).size).toBe(1); invariant(constant);
    const starts = new Set(Array.from({ length: 80 }, (_, i) => createPracticeGame(state.config, 0, seeded(i * 7919)).starter));
    expect(starts.size).toBe(bots + 1);
  });
  it("maps each of the 52 equally likely sampler outputs to a different identity", () => {
    const seen = new Set<string>();
    for (let n = 0; n < 52; n++) { const state = acting(); const next = apply(state, 0, { type: "draw" }, 1, () => n); seen.add(JSON.stringify(next.drawn!.identity)); }
    expect(seen.size).toBe(52); expect(() => secureRandomInt(0)).toThrow();
  });
  it("rejects out-of-range entropy instead of biasing integer sampling", () => {
    const words = [0xffffffff, 5];
    const entropy = vi.spyOn(globalThis.crypto, "getRandomValues").mockImplementation(buffer => {
      if (buffer instanceof Uint32Array) buffer[0] = words.shift()!;
      return buffer;
    });
    try { expect(secureRandomInt(3)).toBe(2); expect(entropy).toHaveBeenCalledTimes(2); }
    finally { entropy.mockRestore(); }
  });
  it("projects only the human bottom two, hides on Ready and never leaks bot draws", () => {
    let state = fresh(3); const view = projectPractice(state, 0);
    expect(view.mode).toBe("practice"); expect(view.players[0].slots.map(s => s.card.visibility)).toEqual(["hidden", "hidden", "private", "private"]);
    for (const p of view.players.slice(1)) for (const slot of p.slots) expect(slot.card).toEqual({ visibility: "hidden" });
    state = apply(state, 0, { type: "ready" }, 1); expect(projectPractice(state, 1).players[0].slots.every(s => s.card.visibility === "hidden")).toBe(true);
    for (let seat = 1; seat < 4; seat++) state = apply(state, seat, { type: "ready" }, seat + 1);
    expect(state.activeSeat).toBe(state.starter); state.activeSeat = 1;
    state = apply(state, 1, { type: "draw" }, 7, seeded(2)); expect(projectPractice(state, 7).drawn).toEqual({ visibility: "hidden" });
  });
  it("starts all-ready or at the exact standard deadline; casual waits for human readiness", () => {
    let state = fresh(1, "medium", "standard"); expect(state.deadline).toBe(15000);
    expect(tickPractice(state, 14999)).toBe(state); state = tickPractice(state, 15000); expect(state.phase).toBe("AWAITING_DRAW");
    const casual = fresh(); expect(tickPractice(casual, 100000)).toBe(casual);
    expect(() => apply(state, 0, { type: "ready" }, 15001)).toThrow();
  });
});

describe("turns and every power", () => {
  it("enforces turn ownership, keeps draw/action/power on one budget, and replaces only occupied own slots without a displaced power", () => {
    let state = acting(); state.config.timers = "standard"; state.deadline = 40000; state.actionDeadline = 40000;
    expect(() => apply(state, 1, { type: "draw" }, 1)).toThrow(/another player/);
    state = apply(state, 0, { type: "draw" }, 1000, seeded(3)); expect(state.deadline).toBe(40000);
    const drawn = state.drawn!.id; const old = state.players[0].slots[0]!.id; rig(state, 0, 0, "Q");
    expect(() => apply(state, 0, { type: "replace", target: target(state, 1) }, 2000)).toThrow();
    state = apply(state, 0, { type: "replace", target: target(state) }, 2000);
    expect(state.players[0].slots[0]!.id).toBe(drawn); expect(state.discards.at(-1)!.id).toBe(old); expect(state.phase).toBe("NORMAL_SNAP"); expect(state.power).toBeNull(); expect(state.deadline).toBe(17000); invariant(state);
    const empty = acting(); empty.players[0].slots[0] = null;
    const drawnState = apply(empty, 0, { type: "draw" }, 1); expect(() => apply(drawnState, 0, { type: "replace", target: { seat: 0, slot: 0, instanceId: "old" } }, 2)).toThrow();
  });
  it("does not reset the shared action budget when a power begins near its deadline", () => {
    let state = acting(); state.config.timers = "standard"; state.deadline = 40000; state.actionDeadline = 40000;
    state = apply(state, 0, { type: "draw" }, 39000, () => 6); state = apply(state, 0, { type: "discard" }, 39900);
    expect(state.phase).toBe("CARD_POWER"); expect(state.deadline).toBe(40000);
    expect(() => apply(state, 0, { type: "power", targets: [target(state)] }, 40000)).toThrow(/expired/);
    state = tickPractice(state, 40000); expect(state.phase).toBe("NORMAL_SNAP"); expect(state.deadline).toBe(55000);
  });
  it.each(["7", "8", "9", "10"])("%s selectively peeks once, with correct own/opponent targeting and no public leak", rank => {
    let state = powerState(rank); const own = ["7", "8"].includes(rank); const t = target(state, own ? 0 : 1);
    expect(() => apply(state, 0, { type: "power", targets: [target(state, own ? 1 : 0)] }, 3)).toThrow();
    state = apply(state, 0, { type: "power", targets: [t] }, 3); expect(state.power!.stage).toBe("peek");
    expect(state.players[0].knowledge[t.instanceId]).toBeDefined(); expect(projectPractice(state, 3).players[t.seat].slots[t.slot].card.visibility).toBe("private");
    expect(() => apply(state, 0, { type: "power", targets: [t] }, 4)).toThrow(/already/);
    state = apply(state, 0, { type: "finish-power" }, 4); expect(state.phase).toBe("NORMAL_SNAP"); expect(projectPractice(state, 4).players[t.seat].slots[t.slot].card).toEqual({ visibility: "hidden" });
  });
  it("a bot's authorized Queen peek stays out of the human view and other knowledge states", () => {
    let state = powerState("Q"); state.activeSeat = 1;
    const pair = [target(state, 1, 0), target(state, 0, 0)];
    state = apply(state, 1, { type: "power", targets: pair }, 3);
    expect(state.players[1].knowledge[pair[1].instanceId]).toBeDefined();
    const human = projectPractice(state, 3); expect(human.title).toContain("Sage is using a Q power");
    for (const player of human.players) for (const slot of player.slots) expect(slot.card).toEqual({ visibility: "hidden" });
    expect(observeBot(state, 0).slots.find(slot => slot.instanceId === pair[1].instanceId)?.known).toBeUndefined();
  });
  it("Jack swaps distinct owners blind without granting either new knowledge; memories follow instances", () => {
    let state = powerState("J"); const a = target(state, 0, 0); const b = target(state, 1, 0);
    expect(() => apply(state, 0, { type: "power", targets: [a, target(state, 0, 1)] }, 3)).toThrow(/different/);
    const before = structuredClone(state.players.map(p => p.knowledge));
    state.players[1].knowledge[a.instanceId] = { identity: { ...state.players[0].slots[0]!.identity }, seenTurn: state.turn };
    state = apply(state, 0, { type: "power", targets: [a, b] }, 3);
    expect(state.players[0].slots[0]!.id).toBe(b.instanceId); expect(state.players[1].slots[0]!.id).toBe(a.instanceId);
    expect(state.players[0].knowledge).toEqual(before[0]); expect(state.players[1].knowledge[b.instanceId]).toBeUndefined();
    expect(observeBot(state, 1).slots.find(s => s.instanceId === a.instanceId)?.known).toEqual(state.players[1].slots[0]!.identity);
  });
  it.each([false, true])("Queen peeks a fixed pair and optional swap=%s", swap => {
    let state = powerState("Q"); const pair = [target(state, 0, 0), target(state, 1, 0)];
    state = apply(state, 0, { type: "power", targets: pair }, 3); expect(state.power!.stage).toBe("queen");
    for (const t of pair) expect(projectPractice(state, 3).players[t.seat].slots[t.slot].card.visibility).toBe("private");
    state = apply(state, 0, { type: "finish-power", swap }, 4);
    expect(state.players[0].slots[0]!.id).toBe(pair[swap ? 1 : 0].instanceId); expect(state.players[1].knowledge[pair[0].instanceId]).toBeUndefined();
  });
  it("all powers can be skipped and a non-Queen cannot invoke a swap", () => {
    for (const rank of ["7", "8", "9", "10", "J", "Q"]) expect(apply(powerState(rank), 0, { type: "finish-power" }, 3).phase).toBe("NORMAL_SNAP");
    expect(() => apply(powerState("7"), 0, { type: "finish-power", swap: true }, 3)).toThrow();
  });
});

describe("sequential snaps, penalties, transfer and stable slots", () => {
  it("correct own snap matches rank regardless of suit and leaves a stable hole", () => {
    let state = snapState(); rig(state, 0, 1, "5", "hearts"); const other = state.players[0].slots[2]!.id;
    state = apply(state, 0, { type: "snap", target: target(state, 0, 1), version: 1 }, 1000);
    expect(state.players[0].slots[1]).toBeNull(); expect(state.players[0].slots[2]!.id).toBe(other); expect(state.discardVersion).toBe(2); expect(state.deadline).toBe(15000); expect(state.transfer).toBeNull();
  });
  it.each([true, false])("incorrect own=%s snap changes discard, grants two hidden penalties and never transfers", own => {
    let state = snapState(); const seat = own ? 0 : 1; rig(state, seat, 1, "3"); state.players[0].slots[0] = null;
    const oldOccupied = state.players[0].slots[2]!.id; const count = occupied(state, 0).length;
    state = apply(state, 0, { type: "snap", target: target(state, seat, 1), version: 1 }, 1000, seeded(4));
    expect(state.discards.at(-1)!.identity.rank).toBe("3"); expect(state.transfer).toBeNull(); expect(occupied(state, 0)).toHaveLength(count + (own ? 1 : 2));
    expect(state.players[0].slots[2]!.id).toBe(oldOccupied); expect(state.players[0].slots[0]).not.toBeNull();
    if (!own) expect(state.players[1].slots[1]).toBeNull();
    for (const slot of projectPractice(state, 1000).players[0].slots) expect(slot.card.visibility).toBe("hidden");
    const penalties = state.players[0].slots.filter(c => c && Number(c.id.split("-c").at(-1)) >= 8);
    expect(penalties).toHaveLength(2); for (const c of penalties) expect(state.players[0].knowledge[c!.id]).toBeUndefined();
  });
  it("fills all existing holes ascending before appending, without limiting hand growth", () => {
    let state = snapState(); state.players[0].slots[0] = null; state.players[0].slots[3] = null; rig(state, 1, 0, "2");
    const stable = state.players[0].slots[1]!.id;
    state = apply(state, 0, { type: "snap", target: target(state, 1), version: 1 }, 1000, () => 0);
    expect(state.players[0].slots).toHaveLength(4); expect(state.players[0].slots[0]).not.toBeNull(); expect(state.players[0].slots[3]).not.toBeNull(); expect(state.players[0].slots[1]!.id).toBe(stable);
    for (let n = 0; n < 9; n++) { const t = occupied(state, 1)[0]; if (!t) break; state.players[1].slots[t.slot]!.identity.rank = "2"; state.discards.at(-1)!.identity.rank = "5"; state = apply(state, 0, { type: "snap", target: t, version: state.discardVersion }, 1100 + n, () => 0); }
    expect(state.players[0].slots.length).toBeGreaterThan(4);
  });
  it.each(["NORMAL_SNAP", "FINAL_SNAP"] as const)("correct opponent snap pauses %s, selects after validation and resumes saved time", resume => {
    let state = snapState(); state.phase = resume; rig(state, 1, 0, "5"); const source = target(state, 0, 0); const incoming = state.players[0].slots[0]!.id;
    state = apply(state, 0, { type: "snap", target: target(state, 1), version: 1 }, 6000);
    expect(state.phase).toBe("AWAITING_SNAP_TRANSFER"); expect(state.transfer!.remainingMs).toBe(9000); expect(state.players[1].slots[0]).toBeNull();
    expect(() => apply(state, 1, { type: "snap", target: target(state, 1, 1), version: 2 }, 7000)).toThrow();
    expect(() => apply(state, 1, { type: "transfer", target: target(state, 1, 1) }, 7000)).toThrow();
    state = apply(state, 0, { type: "transfer", target: source }, 9000);
    expect(state.phase).toBe(resume); expect(state.deadline).toBe(18000); expect(state.players[0].slots[0]).toBeNull(); expect(state.players[1].slots[0]!.id).toBe(incoming); expect(state.players[1].knowledge[incoming]).toBeUndefined();
  });
  it("uses the new discard after a wrong snap and processes the next request sequentially", () => {
    let state = snapState(); rig(state, 0, 0, "A"); rig(state, 0, 1, "A", "hearts");
    state = apply(state, 0, { type: "snap", target: target(state, 0, 0), version: 1 }, 1000, () => 7);
    expect(state.discardVersion).toBe(2); expect(state.discards.at(-1)!.identity.rank).toBe("A");
    const original = structuredClone(state); const second = target(state, 0, 1);
    expect(() => apply(state, 0, { type: "snap", target: second, version: 1 }, 1100)).toThrow(/Stale/); expect(state).toEqual(original);
    state = apply(state, 0, { type: "snap", target: second, version: 2 }, 1200);
    expect(state.discardVersion).toBe(3); expect(occupied(state, 0)).toHaveLength(4); expect(state.players[0].slots[1]).toBeNull();
  });
  it("empty-hand opponent snaps, stale versions, changed instances and duplicate actions are rejected without mutation", () => {
    const state = snapState(); const t = target(state, 0); const original = structuredClone(state);
    expect(() => apply(state, 0, { type: "snap", target: t, version: 0 }, 1000)).toThrow(/Stale/); expect(state).toEqual(original);
    expect(() => apply(state, 0, { type: "snap", target: { ...t, instanceId: "stale" }, version: 1 }, 1000)).toThrow();
    state.players[0].slots.fill(null); expect(() => apply(state, 0, { type: "snap", target: target(state, 1), version: 1 }, 1000)).toThrow(/empty hand/);
    const second = snapState(); rig(second, 0, 0, "5"); const next = apply(second, 0, { type: "snap", target: target(second), version: 1 }, 1000);
    expect(() => apply(next, 0, { type: "snap", target: target(second), version: 2 }, 1001)).toThrow();
  });
  it("standard transfer expiry uniformly selects an occupied own source and preserves snap remainder", () => {
    let state = snapState(); state.config.timers = "standard"; rig(state, 1, 0, "5"); state.players[0].slots[0] = null;
    state = apply(state, 0, { type: "snap", target: target(state, 1), version: 1 }, 1000); expect(state.deadline).toBe(11000);
    const possibilities = occupied(state, 0);
    for (let i = 0; i < possibilities.length; i++) { const resolved = tickPractice(state, 11000, () => i); expect(resolved.players[1].slots[0]!.id).toBe(possibilities[i].instanceId); expect(resolved.deadline).toBe(25000); }
  });
});

describe("timeouts and complete endgame", () => {
  it("no draw skips, undecided draw auto-discards, unused powers expire and decisions continue without auto-CABO", () => {
    let state = acting(); state.config.timers = "standard"; state.deadline = 40000; state.actionDeadline = 40000;
    const skipped = tickPractice(state, 40000); expect(skipped.activeSeat).toBe(1); expect(skipped.phase).toBe("AWAITING_DRAW");
    state = apply(state, 0, { type: "draw" }, 1000, () => 6); state = tickPractice(state, 40000); expect(state.phase).toBe("NORMAL_SNAP"); expect(state.power).toBeNull();
    state = tickPractice(state, 55000); expect(state.phase).toBe("CABO_DECISION"); state = tickPractice(state, 60000); expect(state.activeSeat).toBe(1); expect(state.caboCaller).toBeNull();
    let power = powerState("Q"); power.config.timers = "standard"; power.deadline = 40000; power = tickPractice(power, 40000); expect(power.phase).toBe("NORMAL_SNAP");
  });
  it.each([1, 2, 3] as const)("CABO gives each of %i opponents one final turn, then final snaps, reveal and one finalization", bots => {
    let state = fresh(bots, "hard", "standard"); state.phase = "CABO_DECISION"; state.activeSeat = 0; state.deadline = 5000;
    expect(() => apply({ ...state, phase: "NORMAL_SNAP" }, 0, { type: "call-cabo" }, 1)).toThrow();
    state = apply(state, 0, { type: "call-cabo" }, 1); const turns: number[] = [];
    while (state.phase !== "FINAL_SNAP") { turns.push(state.activeSeat); state = tickPractice(state, state.deadline!); }
    expect(turns).toEqual(Array.from({ length: bots }, (_, n) => n + 1));
    const finalDeadline = state.deadline!; expect(finalDeadline - state.phaseStartedAt).toBe(60000);
    state = tickPractice(state, finalDeadline); expect(state.phase).toBe("FINAL_REVEAL"); expect(state.results).toBeNull();
    while (state.phase !== "FINISHED") state = tickPractice(state, state.deadline!);
    expect(state.results).toEqual(scoreGame(state)); expect(tickPractice(state, 999999)).toBe(state);
    expect(() => apply(state, 0, { type: "draw" }, 999999)).toThrow();
  });
  it.each([1, 2, 3])("orders the final round correctly when seat %i calls", caller => {
    let state = fresh(3, "hard", "standard"); state.phase = "CABO_DECISION"; state.activeSeat = caller; state.deadline = 5000;
    state = apply(state, caller, { type: "call-cabo" }, 1); const actual: number[] = [];
    while (state.phase !== "FINAL_SNAP") { actual.push(state.activeSeat); state = tickPractice(state, state.deadline!); }
    expect(actual).toEqual([1, 2, 3].map(offset => (caller + offset) % 4)); expect(actual).not.toContain(caller);
  });
  it("scores both red kings as negative, empty hands zero and ties with 1,1,3,4", () => {
    const state = fresh(3); state.players.forEach(p => p.slots.fill(null));
    state.players[0].slots[0] = { id: "red", identity: { rank: "K", suit: "hearts" } }; state.players[0].slots[1] = { id: "ace", identity: { rank: "A", suit: "clubs" } };
    state.players[1].slots[0] = { id: "red2", identity: { rank: "K", suit: "diamonds" } }; state.players[1].slots[1] = { id: "ace2", identity: { rank: "A", suit: "hearts" } };
    state.players[3].slots[0] = { id: "five", identity: { rank: "5", suit: "spades" } };
    expect(scoreGame(state).map(r => [r.score, r.rank, r.winner])).toEqual([[-1, 1, true], [-1, 1, true], [0, 3, false], [5, 4, false]]);
    expect(cardValue({ rank: "K", suit: "clubs" })).toBe(13); expect(cardValue({ rank: "K", suit: "spades" })).toBe(13);
  });
  it("casual mode removes only human-decision limits; snaps retain clocks and can be passed early", () => {
    const state = snapState(); expect(() => apply(state, 0, { type: "pass-snaps" }, 100)).toThrow();
    expect(apply(state, 0, { type: "pass-snaps" }, 2000).phase).toBe("CABO_DECISION");
    expect(apply({ ...state, phase: "FINAL_SNAP" }, 0, { type: "pass-snaps" }, 2000).phase).toBe("FINAL_REVEAL");
    state.config.timers = "standard"; expect(() => apply(state, 0, { type: "pass-snaps" }, 2000)).toThrow();
  });
});

describe("bot knowledge and policy", () => {
  it("unseen identity changes do not change observations or decisions; other players' knowledge never leaks", () => {
    const state = acting(); state.activeSeat = 1; state.phase = "AWAITING_DECISION"; state.drawn = { id: "draw", identity: { rank: "3", suit: "clubs" } };
    const before = observeBot(state, 1); const decision = chooseBotAction(before, seeded(10));
    for (const player of state.players) for (const card of player.slots) if (card && !state.players[1].knowledge[card.id]) card.identity = { rank: "K", suit: "hearts" };
    state.players[0].knowledge[state.players[0].slots[0]!.id] = { identity: { rank: "Q", suit: "spades" }, seenTurn: 0 };
    expect(observeBot(state, 1)).toEqual(before); expect(chooseBotAction(observeBot(state, 1), seeded(10))).toEqual(decision);
    expect(observeBot(state, 0).drawn).toBeNull();
  });
  it("memory strength differs by difficulty without granting new information", () => {
    const state = fresh(); state.turn = 20;
    state.config.difficulty = "easy"; expect(observeBot(state, 1).slots.filter(s => s.known)).toHaveLength(0);
    state.config.difficulty = "hard"; expect(observeBot(state, 1).slots.filter(s => s.known)).toHaveLength(2);
    const unknown = practiceTargets(state); expect(unknown).toEqual([]);
  });
  it("keeps a known negative-only hand instead of offloading its red King in an opponent snap", () => {
    const state = snapState("K"); state.config.difficulty = "hard"; state.activeSeat = 1;
    state.players[1].slots.forEach((_, slot) => { if (slot !== 2) state.players[1].slots[slot] = null; });
    rig(state, 1, 2, "K", "hearts"); rig(state, 0, 0, "K", "diamonds");
    for (const t of [target(state, 1, 2), target(state, 0, 0)]) state.players[1].knowledge[t.instanceId] = { identity: { ...state.players[t.seat].slots[t.slot]!.identity }, seenTurn: state.turn };
    expect(chooseBotAction(observeBot(state, 1), () => 99)).toBeNull();
  });
  it("prefers low draws, uses remembered snaps, transfers high values and calls with a strong low hand", () => {
    const state = acting(); state.activeSeat = 1; state.phase = "AWAITING_DECISION"; state.drawn = { id: "draw", identity: { rank: "A", suit: "spades" } };
    expect(chooseBotAction(observeBot(state, 1), () => 99)?.type).toBe("replace");
    state.phase = "NORMAL_SNAP"; state.discardVersion = 1; state.discards = [{ id: "d", identity: { ...state.players[1].slots[2]!.identity } }];
    expect(chooseBotAction(observeBot(state, 1), () => 99)?.type).toBe("snap");
    state.phase = "CABO_DECISION"; state.players[1].slots.fill(null); expect(chooseBotAction(observeBot(state, 1), () => 99)?.type).toBe("call-cabo");
  });
});

/** Same bot driver and engine as the browser; virtual wall time avoids waiting
 * minutes per test. Seat zero is driven by a knowledge-limited policy here. */
export function playToEnd(bots: 1 | 2 | 3, difficulty: Difficulty, seed: number) {
  const random = seeded(seed); const driver = new BotDriver(); let state = createPracticeGame({ bots, difficulty, timers: "standard", name: "Human seat" }, 0, random); let now = 0; let steps = 0;
  while (state.phase !== "FINISHED" && steps++ < 2500) {
    const move = driver.next(state, random, true);
    if (move) { now += 150; if (state.deadline !== null && now >= state.deadline) state = tickPractice(state, now, random); else state = apply(state, move.actor, move.action, now, random); }
    else { expect(state.deadline).not.toBeNull(); now = state.deadline!; state = tickPractice(state, now, random); }
    invariant(state);
  }
  expect(state.phase, `seed ${seed}, ${bots} bots, ${difficulty}, turn ${state.turn}`).toBe("FINISHED"); expect(state.results).toEqual(scoreGame(state)); return { state, steps };
}
describe("complete randomized bot-only matches", () => {
  for (const bots of [1, 2, 3] as const) for (const difficulty of ["easy", "medium", "hard"] as const) {
    it(`finishes 20 ${bots + 1}-player ${difficulty} matches without duplicate instances, deadlocks or invalid transitions`, () => {
      for (let seed = 1; seed <= 20; seed++) playToEnd(bots, difficulty, seed * 9137);
    }, 30000);
  }
});
