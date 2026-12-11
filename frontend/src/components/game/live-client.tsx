"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import type { JsonRpcProvider } from "ethers";
import { LIVE_BLOCKERS, readLiveConfig } from "@/lib/web3/config";
import { createReadProvider, readConfirmedGame, subscribeGameEvents, type ConfirmedGame } from "@/lib/web3/contracts";
import { SiteHeader } from "../layout/site-header";
import { SiteFooter } from "../layout/site-footer";
import { useWalletSession } from "../layout/wallet-control";
import { Icon } from "../ui/icon";
import { PHASE_LABELS } from "@/game/types";
export function LiveClient() {
  const { connected } = useWalletSession();
  const [gameId, setGameId] = useState("1");
  const [state, setState] = useState<ConfirmedGame | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const provider = useRef<JsonRpcProvider | null>(null);
  const request = useRef(0);
  let config;
  let configurationError = "";
  try { config = readLiveConfig({ NEXT_PUBLIC_GAME_ADDRESS: process.env.NEXT_PUBLIC_GAME_ADDRESS, NEXT_PUBLIC_SEPOLIA_RPC_URL: process.env.NEXT_PUBLIC_SEPOLIA_RPC_URL }); } catch (reason) { configurationError = reason instanceof Error ? reason.message : "Invalid configuration."; }
  const address = config?.gameAddress ?? null;
  const rpc = config?.rpcUrl ?? null;
  const refresh = useCallback(async (id: string) => {
    if (!address || !rpc) return;
    const sequence = ++request.current;
    setBusy(true); setError("");
    try {
      if (!/^[1-9]\d{0,30}$/.test(id)) throw new Error("Invalid game ID.");
      provider.current ??= createReadProvider(rpc);
      const result = await readConfirmedGame(provider.current, address, BigInt(id));
      if (sequence === request.current) setState(result);
    } catch { if (sequence === request.current) { setState(null); setError("Unable to read this game. Check the Sepolia RPC, address, game ID and ABI compatibility. No transaction was sent."); } }
    finally { if (sequence === request.current) setBusy(false); }
  }, [address, rpc]);
  const loadedId = state?.gameId.toString() ?? null;
  useEffect(() => {
    if (!loadedId || !provider.current || !address) return;
    const currentProvider = provider.current;
    let active = true;
    let unsubscribe: (() => Promise<void>) | undefined;
    void subscribeGameEvents(currentProvider, address, BigInt(loadedId), () => { if (active) void refresh(loadedId); }).then(stop => { if (active) unsubscribe = stop; else void stop(); }).catch(() => { /* Polling still refreshes confirmed state if logs are unavailable. */ });
    const timer = window.setInterval(() => { void refresh(loadedId); }, 12_000);
    return () => { active = false; window.clearInterval(timer); void unsubscribe?.(); };
  }, [loadedId, address, refresh]);
  useEffect(() => () => { request.current++; provider.current?.destroy(); }, []);
  return <div className="page-shell"><a className="skip-link" href="#live-content">Skip to integration status</a><SiteHeader wallet/><main className="live-main" id="live-content"><div className="page-intro"><h1>On-chain status</h1><p>Live games are not connected. Bot practice runs locally; future on-chain games use Solidity and Zama FHE.</p></div><div className="live-summary"><div><span className="mode-pill">Read only</span><h2>No game transactions enabled.</h2><p>There is no independently verified game deployment configured by default. The merged contract requires token funding, which conflicts with approved free-to-play gameplay.</p><Link className="button primary" href="/play">Play local practice</Link></div><dl><div><dt>Wallet</dt><dd>{connected ? "Connected · Sepolia" : "Not connected"}</dd></div><div><dt>Game deployment</dt><dd>{address ? "Configured · unverified" : "Not configured"}</dd></div><div><dt>Zama decryption</dt><dd>Client not connected</dd></div><div><dt>Gameplay writes</dt><dd>Blocked</dd></div></dl></div>
    <section className="blocker-section"><span className="eyebrow">Integration blockers</span><h2>Before live play</h2><div className="blocker-grid">{LIVE_BLOCKERS.map(blocker => <article key={blocker.id}><span className="issue-tag">{blocker.id}</span><h3>{blocker.title}</h3><p>{blocker.detail}</p></article>)}</div><p className="muted">Also pending: private-decryption timing, transfer-proof recovery, large-snapshot cost and live SDK/proof verification. Frontend visibility cannot repair contract confidentiality.</p></section>
    <section className="readonly-panel"><div><span className="eyebrow">Public reads</span><h2>Inspect a game</h2><p>Configure a Sepolia RPC and game address in the frontend environment to enable read-only inspection. Configuration does not prove deployment correctness. No keys or proofs are needed for public reads.</p><form onSubmit={event => { event.preventDefault(); void refresh(gameId); }}><label className="field-label" htmlFor="live-game-id">On-chain game ID</label><div className="inline-form"><input id="live-game-id" inputMode="numeric" value={gameId} onChange={event => setGameId(event.target.value)}/><button className="button secondary" disabled={!address || !rpc || busy}>{busy ? "Reading confirmed state…" : "Read public state"}</button></div></form>{(!address || !rpc) && <p className="notice">Configure a Sepolia RPC and game address to enable reads.</p>}{configurationError && <p role="alert" className="notice error-notice">{configurationError}</p>}{error && <p role="alert" className="notice error-notice">{error}</p>}</div>{state ? <div className="confirmed-snapshot"><span className="mode-pill">CONFIRMED READ · BLOCK {state.blockNumber}</span><h3>{PHASE_LABELS[state.phase]}</h3><p>Game {state.gameId.toString()} · target version {state.discardVersion.toString()}</p><ul>{state.seats.map(seat => <li key={seat.seat}>Seat {seat.seat + 1} · {seat.slots.filter(slot => slot.occupied).length} cards · {seat.ready ? "Ready" : "Not ready"}</li>)}</ul><p className="muted">Card handles remain encrypted. No private decryption was requested.</p></div> : <div className="empty-state"><Icon name="lock" size={35}/><h3>No game loaded</h3><p>Only confirmed public state appears here.</p></div>}</section>
    <div className="integration-note"><Icon name="info"/><p>Public decryption output is provisional until Solidity verifies its proof. No Zama result, transaction hash, address or deployment status is fabricated. The wallet button requests connection only, never token permissions.</p></div></main><SiteFooter/></div>;
}
