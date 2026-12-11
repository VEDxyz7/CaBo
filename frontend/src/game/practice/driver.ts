import { chooseBotAction, observeBot } from "./bots";
import type { PracticeAction, PracticeState, RandomInt } from "./types";

/** Scheduling bookkeeping, not game authority. Each bot considers each version
 * once, and attempts at most two snaps per window instead of gambling forever. */
export class BotDriver {
  private window = -1;
  private considered = new Set<string>();
  private counts = new Map<number, number>();
  next(state: PracticeState, random: RandomInt, includeHuman = false): { actor: number; action: PracticeAction } | null {
    const seats = state.players.filter(p => p.bot || includeHuman).map(p => p.seat);
    if (state.phase === "INITIAL_PEEK") {
      const seat = seats.find(s => !state.players[s].ready);
      return seat === undefined ? null : { actor: seat, action: { type: "ready" } };
    }
    if (["NORMAL_SNAP", "FINAL_SNAP"].includes(state.phase)) {
      if (this.window !== state.windowId) { this.window = state.windowId; this.considered.clear(); this.counts.clear(); }
      const offset = random(Math.max(1, seats.length));
      const ordered = [...seats.slice(offset), ...seats.slice(0, offset)];
      for (const seat of ordered) {
        const key = `${state.discardVersion}:${seat}`;
        if (this.considered.has(key) || (this.counts.get(seat) ?? 0) >= 2) continue;
        this.considered.add(key);
        const action = chooseBotAction(observeBot(state, seat), random);
        if (action) { this.counts.set(seat, (this.counts.get(seat) ?? 0) + 1); return { actor: seat, action }; }
      }
      return null;
    }
    const seat = state.phase === "AWAITING_SNAP_TRANSFER" ? state.transfer!.snapper : state.activeSeat;
    if (!seats.includes(seat)) return null;
    const action = chooseBotAction(observeBot(state, seat), random);
    return action ? { actor: seat, action } : null;
  }
  settled(state: PracticeState): boolean {
    return state.players.filter(p => p.bot).every(p => this.considered.has(`${state.discardVersion}:${p.seat}`) || (this.counts.get(p.seat) ?? 0) >= 2);
  }
}
