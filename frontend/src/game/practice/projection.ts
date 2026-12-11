import type { GameView, Selection } from "../types";
import type { PracticeState, Target } from "./types";

export function practiceInstruction(state: PracticeState): { title: string; instruction: string } {
  const actor = state.players[state.activeSeat].name;
  switch (state.phase) {
    case "INITIAL_PEEK": return { title: "Two cards. Make them count.", instruction: state.players[0].ready ? "You’re ready. Waiting for the bots to finish their first look." : "Remember your bottom two cards, then press Ready. The other cards stay unknown." };
    case "AWAITING_DRAW": return { title: state.activeSeat === 0 ? "Your turn. Take a card." : `${actor} is thinking…`, instruction: "Draw privately, then discard it or replace one occupied card in your hand." };
    case "AWAITING_DECISION": return { title: state.activeSeat === 0 ? "Keep it or leave it?" : `${actor} is choosing a card…`, instruction: "Your private draw is in its own tray. Discard it, or select an occupied own slot to replace." };
    case "CARD_POWER": {
      const rank = state.power!.rank;
      if (state.activeSeat !== 0) return { title: `${actor} is using a ${rank} power…`, instruction: "The bot is choosing its targets. Only the player using a peek sees its result; watch for face-down card movements." };
      if (state.power!.stage === "queen") return { title: "Now you know. Swap or keep?", instruction: "The Queen may swap only this peeked pair. Neither recipient gets a new peek." };
      if (state.power!.stage === "peek") return { title: "A private advantage.", instruction: "Remember what you see, then turn the card face down to continue." };
      return { title: `${rank} · ${["7", "8"].includes(rank) ? "Peek at your own card" : ["9", "10"].includes(rank) ? "Peek at an opponent card" : rank === "J" ? "Make a blind swap" : "Peek at a pair"}`, instruction: ["J", "Q"].includes(rank) ? "Select two occupied cards belonging to different players. You may skip this power." : "Select one highlighted occupied card, or skip the power." };
    }
    case "NORMAL_SNAP": return { title: "See a match? Snap it.", instruction: "Select an own or opponent card matching the discard rank. Wrong snaps cost two unseen cards. Bots can snap too." };
    case "FINAL_SNAP": return { title: "One last chance.", instruction: "Everyone can snap. When this final window ends, the remaining cards are revealed and scored." };
    case "AWAITING_SNAP_TRANSFER": return { title: state.transfer!.snapper === 0 ? "Correct snap. Pass one card." : `${state.players[state.transfer!.snapper].name} is selecting a transfer…`, instruction: "Select an occupied own source after validation. It moves face down into the opponent’s reserved hole; snap time resumes afterward." };
    case "CABO_DECISION": return { title: state.activeSeat === 0 ? state.caboCaller === null ? "How low will you go?" : "Your final turn is complete." : `${actor} is making the call…`, instruction: state.caboCaller === null ? "Call CABO to give every other player exactly one final turn, or continue playing." : "The caller gets no more turns. Continue to the next final turn." };
    case "FINAL_REVEAL": return { title: "Cards on the table.", instruction: "Revealing the remaining hands. Lowest signed total wins; tied players share their rank." };
    case "FINISHED": return { title: "A little less goes a long way.", instruction: "Your match is complete. Play a fresh rematch or choose a different table." };
  }
}

/** Human projection: remembered identities stay out of props except a current authorized view. */
export function projectPractice(state: PracticeState, now: number): GameView {
  let revealIndex = 0;
  const latest = state.events.at(-1);
  return {
    mode: "practice", gameId: state.id, phase: state.phase, ...practiceInstruction(state), viewer: 0, activeSeat: state.transfer?.snapper ?? state.activeSeat,
    duration: state.phase === "FINAL_SNAP" ? 60 : state.phase === "NORMAL_SNAP" || state.phase === "INITIAL_PEEK" ? 15 : state.phase === "AWAITING_SNAP_TRANSFER" ? 10 : state.phase === "CABO_DECISION" ? 5 : 40,
    remaining: state.deadline === null ? 0 : Math.max(0, Math.ceil((state.deadline - now) / 1000)), paused: state.deadline === null, status: state.phase === "FINAL_REVEAL" ? "final-reveal" : "idle",
    players: state.players.map(player => ({
      seat: player.seat, name: player.name, wallet: "", ready: player.ready,
      slots: player.slots.map((card, slot) => {
        const publiclyRevealed = card && (state.phase === "FINISHED" || (state.phase === "FINAL_REVEAL" && revealIndex++ < state.revealed));
        const initial = player.seat === 0 && state.phase === "INITIAL_PEEK" && !player.ready && slot >= 2 && slot < 4;
        const powerPeek = state.activeSeat === 0 && state.phase === "CARD_POWER" && state.power?.stage !== "select" && state.power?.targets.some(t => card && t.instanceId === card.id);
        return { slot, instanceId: card?.id ?? `hole-${player.seat}-${slot}`, occupied: Boolean(card), card: card && (publiclyRevealed || initial || powerPeek) ? { visibility: publiclyRevealed ? "public" as const : "private" as const, identity: { ...card.identity } } : { visibility: "hidden" as const }, fresh: Boolean(card && latest?.instances.includes(card.id)) };
      }),
    })),
    discard: state.discards.at(-1) ? { ...state.discards.at(-1)!.identity } : null, discardVersion: state.discardVersion,
    drawn: state.drawn ? state.activeSeat === 0 ? { visibility: "private", identity: { ...state.drawn.identity } } : { visibility: "hidden" } : null,
    actions: [], activity: state.events.map(e => e.text),
    ...(state.caboCaller !== null ? { caboCaller: state.caboCaller, finalTurns: ["FINAL_SNAP", "FINAL_REVEAL", "FINISHED"].includes(state.phase) ? 0 : state.finalQueue.length + 1 } : {}),
    ...(state.phase === "FINAL_REVEAL" ? { revealProgress: { verified: state.revealed, total: state.players.reduce((n, p) => n + p.slots.filter(Boolean).length, 0) } } : {}),
    ...(state.results ? { results: state.results.map(r => ({ ...r })) } : {}),
  };
}

export function practiceTargets(state: PracticeState, selected: Selection[] = []): string[][] {
  const all: Target[] = state.players.flatMap(player => player.slots.flatMap((card, slot) => card ? [{ seat: player.seat, slot, instanceId: card.id }] : []));
  const keys = (targets: Target[]) => targets.map(t => `${t.seat}:${t.slot}`);
  if (["NORMAL_SNAP", "FINAL_SNAP"].includes(state.phase)) return state.discards.length ? [keys(all.filter(t => t.seat === 0 || state.players[0].slots.some(Boolean)))] : [];
  if (state.phase === "AWAITING_SNAP_TRANSFER" && state.transfer?.snapper === 0) return [keys(all.filter(t => t.seat === 0))];
  if (state.activeSeat !== 0) return [];
  if (state.phase === "AWAITING_DECISION") return [keys(all.filter(t => t.seat === 0))];
  if (state.phase === "CARD_POWER" && state.power?.stage === "select") {
    if (["7", "8"].includes(state.power.rank)) return [keys(all.filter(t => t.seat === 0))];
    if (["9", "10"].includes(state.power.rank)) return [keys(all.filter(t => t.seat !== 0))];
    return [keys(all), keys(all.filter(t => selected[0]?.seat !== t.seat))];
  }
  return [];
}
