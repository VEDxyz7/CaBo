"use client";
import { useEffect, useRef, useState } from "react";
import { Icon } from "../ui/icon";
export function secondsRemaining(deadlineMs: number, nowMs: number): number { return Math.max(0, Math.ceil((deadlineMs - nowMs) / 1000)); }
export function Countdown({ remaining, duration, paused = false, running = true, deadlineMs, resetKey }: { remaining: number; duration: number; paused?: boolean; running?: boolean; deadlineMs?: number; resetKey: string }) {
  const [clock, setClock] = useState({ elapsed: 0, now: 0 });
  const savedElapsed = useRef(0);
  useEffect(() => {
    if (!running || paused) return;
    const start = Date.now();
    const tick = () => { const now = Date.now(); setClock({ elapsed: Math.floor((savedElapsed.current + now - start) / 1000), now }); };
    const timer = window.setInterval(tick, 250);
    return () => { savedElapsed.current += Date.now() - start; window.clearInterval(timer); };
  }, [paused, running, resetKey]);
  // Component is keyed by frame by the parent: scenario clocks cannot leak across frames.
  const seconds = deadlineMs !== undefined && clock.now > 0 ? secondsRemaining(deadlineMs, clock.now) : Math.max(0, remaining - clock.elapsed);
  const expired = seconds === 0;
  return <div className={`countdown ${seconds <= 5 && !paused ? "urgent" : ""}`} role="timer" aria-label={paused ? "Clock paused" : `${seconds} seconds remaining`}>
    <div className="countdown-value"><Icon name="clock" size={17}/><span>{paused ? "Paused" : `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`}</span></div>
    <span className="timer-track" aria-hidden="true"><span style={{ width: `${Math.min(100, (seconds / Math.max(1, duration)) * 100)}%` }}/></span>
    {expired && !paused && <span className="expired-note">Time elapsed · resolution required</span>}
  </div>;
}
