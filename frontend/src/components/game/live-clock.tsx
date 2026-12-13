"use client";
import { useEffect, useState } from "react";
import type { ConfirmedGame } from "@/lib/web3/contracts";
import { liveDuration, liveSecondsRemaining } from "@/game/adapters/live-view";
import { Countdown } from "./countdown";

/** Parent keys by mined block: receipt time anchors interpolation, never a new phase budget. */
export function LiveClock({ game, stale }: { game: ConfirmedGame; stale: boolean }) {
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    const start = performance.now();
    const timer = window.setInterval(() => setElapsed((performance.now() - start) / 1000), 250);
    return () => window.clearInterval(timer);
  }, []);
  const pending = Boolean(game.pendingResolution);
  const unsynchronized = stale || elapsed > 36;
  if (unsynchronized) return <div className="countdown" role="status">Waiting for a fresh Sepolia block · clock unavailable</div>;
  return <div>
    <Countdown resetKey={String(game.blockNumber)} remaining={liveSecondsRemaining(game, elapsed)} duration={liveDuration(game)} paused={pending || !liveDuration(game)} running={false}/>
  </div>;
}
