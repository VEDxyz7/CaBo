"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { applyPracticeAction, createPracticeGame, tickPractice } from "./engine";
import { BotDriver } from "./driver";
import { secureRandomInt } from "./random";
import type { PracticeAction, PracticeConfig, PracticeState } from "./types";

export function usePracticeMatch() {
  const [game, setGame] = useState<PracticeState | null>(null);
  const current = useRef<PracticeState | null>(null);
  const driver = useRef(new BotDriver());
  const [now, setNow] = useState(0);
  const [error, setError] = useState("");
  const [settledRevision, setSettledRevision] = useState(-1);
  const commit = useCallback((state: PracticeState | null) => { current.current = state; setGame(state); }, []);
  const start = useCallback((config: PracticeConfig) => {
    driver.current = new BotDriver(); setSettledRevision(-1); setError(""); const time = Date.now(); setNow(time); commit(createPracticeGame(config, time));
  }, [commit]);
  const act = useCallback((actor: number, action: PracticeAction) => {
    const state = current.current; if (!state) return;
    const time = Date.now(); setNow(time); const resolved = tickPractice(state, time);
    try { const next = applyPracticeAction(resolved, actor, action, time); setError(""); commit(next); }
    catch (reason) { if (resolved !== state) commit(resolved); if (actor === 0) setError(reason instanceof Error ? reason.message : "Please try again."); }
  }, [commit]);
  useEffect(() => {
    if (!game || game.phase === "FINISHED") return;
    const timer = window.setInterval(() => {
      const time = Date.now(); setNow(time);
      if (current.current) { const next = tickPractice(current.current, time); if (next !== current.current) commit(next); }
    }, 200);
    return () => window.clearInterval(timer);
  }, [game?.id, game?.phase, game, commit]);
  useEffect(() => {
    if (!game || game.phase === "FINISHED" || game.phase === "FINAL_REVEAL") return;
    const revision = game.revision;
    const timer = window.setTimeout(() => {
      const latest = current.current;
      if (!latest || latest.revision !== revision || latest.id !== game.id) return;
      const move = driver.current.next(latest, secureRandomInt);
      if (move) act(move.actor, move.action);
      else if (driver.current.settled(latest)) setSettledRevision(latest.revision);
    }, 650 + secureRandomInt(700));
    return () => window.clearTimeout(timer);
  }, [game, act]);
  const exit = useCallback(() => { commit(null); setError(""); }, [commit]);
  return { game, now, error, start, act, exit, botsSettled: Boolean(game && game.revision === settledRevision) };
}
