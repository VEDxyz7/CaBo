"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { readLiveConfig } from "@/lib/web3/config";
import { createReadProvider, subscribeGameEvents, type ConfirmedGame, type Handle } from "@/lib/web3/contracts";
import { createDecryptionGateway } from "@/lib/web3/fhe";
import { createZamaFheClient } from "@/lib/web3/zama";
import type { Provider } from "ethers";
import type { ConnectedWallet } from "@/lib/web3/wallet";
import { createLiveReadAdapter } from "@/game/adapters/live";
import { initialPeekHandles, projectLiveGame } from "@/game/adapters/live-view";
import { PHASE_LABELS } from "@/game/types";
import { SiteHeader } from "../layout/site-header";
import { SiteFooter } from "../layout/site-footer";
import { shortAddress, useWalletSession } from "../layout/wallet-control";
import { GameTable } from "./game-table";
import { LiveClock } from "./live-clock";
import { Results } from "./results";
import { MultiplayerClient } from "./multiplayer-client";
import { verifyMultiplayerDeployment } from "@/lib/web3/multiplayer-policy";
import { StatusPanel } from "./status-panel";

export function LiveClient() {
  const { connected } = useWalletSession();
  const [compatibleWallet, setCompatibleWallet] = useState<ConnectedWallet | null>(null);
  useEffect(() => {
    let active = true;
    if (connected) void verifyMultiplayerDeployment(connected.provider).then(result => { if (active && result.enabled) setCompatibleWallet(connected); }).catch(() => {});
    return () => { active = false; };
  }, [connected]);
  if (connected && compatibleWallet === connected) return <MultiplayerClient wallet={connected}/>;
  // Unmounting a session drops every private result and invalidates asynchronous responses.
  return <LiveSession key={connected ? `${connected.info.uuid}:${connected.address}` : "public"} wallet={connected}/>;
}
function LiveSession({ wallet }: { wallet: ConnectedWallet | null }) {
  const config = useMemo(() => {
    try { return { ...readLiveConfig({ NEXT_PUBLIC_SEPOLIA_RPC_URL: process.env.NEXT_PUBLIC_SEPOLIA_RPC_URL }), error: "" }; }
    catch { return { gameAddress: null, rpcUrl: null, error: "Invalid Sepolia read configuration." }; }
  }, []);
  const [provider, setProvider] = useState<Provider | null>(null);
  useEffect(() => {
    const source = wallet?.provider ?? (config.rpcUrl ? createReadProvider(config.rpcUrl) : null);
    let active = true;
    void Promise.resolve().then(() => { if (active) setProvider(source); });
    return () => { active = false; if (source && !wallet) source.destroy(); };
  }, [wallet, config.rpcUrl]);
  const adapter = useMemo(() => provider ? createLiveReadAdapter(provider) : null, [provider]);
  const [inputId, setInputId] = useState("1");
  const [selectedId, setSelectedId] = useState("");
  const [game, setGame] = useState<ConfirmedGame | null>(null);
  const [busy, setBusy] = useState(false);
  const [stale, setStale] = useState(false);
  const [error, setError] = useState("");
  const [privateView, setPrivateView] = useState<{ context: string; cards: ReadonlyMap<Handle, bigint> } | null>(null);
  const [privateProgress, setPrivateProgress] = useState("");
  const [privateBusy, setPrivateBusy] = useState(false);
  const inFlight = useRef(false);
  const privateInFlight = useRef(false);
  const revision = useRef(0);
  const privateRevision = useRef(0);
  const refresh = useCallback(async (id: string) => {
    if (!adapter || inFlight.current) return;
    inFlight.current = true;
    const current = revision.current;
    setBusy(true);
    try {
      const next = await adapter.readGameState(BigInt(id));
      if (current !== revision.current) return;
      setGame(previous => previous?.blockNumber === next.blockNumber ? previous : next);
      setStale(false); setError("");
    } catch {
      if (current !== revision.current) return;
      privateRevision.current++; setPrivateView(null); setStale(true);
      setError("Unable to synchronize this game. Check Sepolia connectivity and the game ID, then retry. No transaction was sent.");
    } finally { inFlight.current = false; if (current === revision.current) setBusy(false); }
  }, [adapter]);
  useEffect(() => {
    void Promise.resolve().then(() => {
      try {
        const id = new URLSearchParams(window.location.search).get("game") ?? localStorage.getItem("cabo-live-game");
        if (id && /^[1-9]\d{0,30}$/.test(id)) { setInputId(id); setSelectedId(id); }
      } catch { /* Reads still work without browser storage. */ }
    });
  }, []);
  useEffect(() => {
    if (!selectedId || !provider || !adapter) return;
    void Promise.resolve().then(() => { if (active) void refresh(selectedId); });
    let active = true;
    let unsubscribe: (() => Promise<void>) | undefined;
    void subscribeGameEvents(provider, adapter.gameAddress, BigInt(selectedId), () => { if (active) void refresh(selectedId); })
      .then(stop => { if (active) unsubscribe = stop; else void stop(); }).catch(() => { /* Polling also covers missing events. */ });
    const timer = window.setInterval(() => void refresh(selectedId), 6000);
    const online = () => void refresh(selectedId);
    const offline = () => { privateRevision.current++; setPrivateView(null); setStale(true); };
    window.addEventListener("online", online); window.addEventListener("offline", offline);
    const requestRevision = revision; const decryptionRevision = privateRevision;
    return () => { active = false; requestRevision.current++; decryptionRevision.current++; window.clearInterval(timer); window.removeEventListener("online", online); window.removeEventListener("offline", offline); void unsubscribe?.(); };
  }, [selectedId, provider, adapter, refresh]);
  useEffect(() => {
    const requestRevision = revision; const decryptionRevision = privateRevision;
    return () => { requestRevision.current++; decryptionRevision.current++; };
  }, []);

  const context = game ? `${game.gameId}:${game.phase}:${wallet?.address}:${game.seats.flatMap(seat => seat.slots.map(slot => `${slot.instanceId}:${slot.handle}`)).join(",")}` : "";
  const contextRef = useRef(context);
  useEffect(() => { contextRef.current = context; }, [context]);
  const view = game ? projectLiveGame(game, wallet?.address, !stale && privateView?.context === context ? privateView.cards : undefined) : null;
  const handles = game && wallet && !stale ? initialPeekHandles(game, wallet.address) : [];
  async function peek() {
    if (!wallet || !game || !adapter || !handles.length || privateInFlight.current) return;
    privateInFlight.current = true; setPrivateBusy(true); setPrivateView(null);
    const current = ++privateRevision.current;
    const scope = context;
    setPrivateProgress("Initializing Zama SDK and WASM…");
    try {
      const client = createZamaFheClient({ wallet, onPrivateProgress: stage => {
        if (current === privateRevision.current) setPrivateProgress(stage === "wallet" ? "Waiting for wallet signature…" : "Waiting for authorized private decryption…");
      } });
      const cards = await createDecryptionGateway(client).privateView({
        context: { chainId: 11155111, contract: adapter.gameAddress, gameId: game.gameId, viewer: wallet.address, requestId: BigInt(game.blockNumber) },
        handles, permittedHandles: new Set(handles),
      });
      if (current !== privateRevision.current || contextRef.current !== scope) { setPrivateProgress("The private view changed. Refresh before trying again."); return; }
      // Recheck the chain phase after a slow signature/relayer request, before displaying plaintext.
      const confirmed = await adapter.readGameState(game.gameId);
      if (current !== privateRevision.current || confirmed.phase !== "INITIAL_PEEK" || initialPeekHandles(confirmed, wallet.address).join() !== handles.join()) { setPrivateProgress("Initial peek ended or its cards changed. The private result was discarded."); return; }
      setGame(confirmed); setPrivateView({ context: scope, cards }); setPrivateProgress("Private view ready · only your bottom two cards.");
    } catch { if (current === privateRevision.current) { setPrivateView(null); setPrivateProgress("Private view failed or signature declined. Reconnect or retry; no transaction was sent."); } }
    finally { privateInFlight.current = false; setPrivateBusy(false); }
  }
  return <div className="page-shell"><a className="skip-link" href="#live-content">Skip to live game</a><SiteHeader wallet/>
    <main className="live-main" id="live-content">
      <div className="page-intro"><h1>Sepolia table</h1><p>Follow confirmed on-chain games in the CABO table. Local bot practice is always available.</p></div>
      <div className="live-summary"><div><span className="mode-pill">Sepolia demo · public view</span><h2>Connect a wallet to play the Sepolia demo.</h2><p>Live multiplayer uses freely minted mock cUSDT with no real-money value. Connect a Sepolia wallet to prepare demo tokens and join a game. Public inspection sends no transactions; gameplay uses Sepolia test ETH for gas.</p><Link className="button primary" href="/play">Play local practice</Link><Link className="button secondary" href="/lobby?live=1">Multiplayer lobby · deployment status</Link></div><dl>
        <div><dt>Wallet</dt><dd>{wallet ? `${shortAddress(wallet.address)} · Sepolia` : "Not connected · public view"}</dd></div>
        <div><dt>Deployment configuration</dt><dd>{config.gameAddress ? shortAddress(config.gameAddress) : "Unavailable"}</dd></div>
        <div><dt>Game transactions</dt><dd>Connect and verify the demo wallet</dd></div>
        <div><dt>Zama SDK</dt><dd>0.4.1 · private initial peek on request</dd></div>
      </dl></div>
      <section className="readonly-panel"><div><span className="eyebrow">Confirmed Sepolia state</span><h2>Inspect a game</h2><p>Connect a Sepolia wallet or configure NEXT_PUBLIC_SEPOLIA_RPC_URL for public reads. Card ownership never grants blanket viewing permission.</p>
        <form onSubmit={event => {
          event.preventDefault();
          if (!/^[1-9]\d{0,30}$/.test(inputId)) { setError("Enter a positive numeric game ID."); return; }
          if (inputId === selectedId) { void refresh(inputId); return; }
          if (busy || privateBusy) return;
          setPrivateView(null); setGame(null); setError(""); setSelectedId(inputId);
          window.history.replaceState(null, "", `/live?game=${inputId}`);
          try { localStorage.setItem("cabo-live-game", inputId); } catch { /* URL also preserves the public game ID. */ }
        }}><label className="field-label" htmlFor="live-game-id">On-chain game ID</label><div className="inline-form"><input id="live-game-id" inputMode="numeric" value={inputId} onChange={event => setInputId(event.target.value)}/><button className="button secondary" disabled={!adapter || busy || privateBusy}>{busy ? "Synchronizing game state…" : "Read public state"}</button></div></form>
        {!adapter && <p className="notice">Connect a wallet on Sepolia or add a public Sepolia RPC URL to enable reads.</p>}
        {(config.error || error) && <p role="alert" className="notice error-notice">{config.error || error}</p>}
      </div><div className="confirmed-snapshot"><span className="mode-pill">{game ? `CONFIRMED BLOCK ${game.blockNumber}${stale ? " · STALE" : ""}` : "No game loaded"}</span><p>No token permissions or transactions are requested.</p>{game && <><p>{game.seats.length}/{game.maxPlayers} seats · preset {game.preset}{game.preset === 2 ? " · Demo" : ""}</p><ul>{game.seats.map(seat => <li key={seat.seat}>Seat {seat.seat + 1} · {shortAddress(seat.wallet)} · {seat.ready ? "Ready" : "Not ready"}</li>)}</ul></>}</div></section>
      {game && view && <section className="game-main" aria-label="Live Sepolia table">
        <header className="table-toolbar"><div className="room-meta">Game {view.gameId} · {view.spectator ? "Public spectator" : "Your wallet view"}</div><div className="phase-and-clock"><span className="phase-label">{PHASE_LABELS[game.phase]}</span><LiveClock key={`${game.gameId}:${game.blockNumber}`} game={game} stale={stale}/></div></header>
        {view.players.length > 0 ? <GameTable view={view}/> : <p className="notice">Waiting for participants. Connect a Sepolia wallet to join the demo.</p>}
        {view.results ? <Results view={view}/> : <div className="action-dock"><div className="action-copy"><h2>{view.title}</h2><p>{view.instruction}</p></div><div className="action-controls">
          {handles.length > 0 && <button className="button secondary" disabled={privateBusy || busy} onClick={() => void peek()}>{privateBusy ? "Private view in progress…" : "Privately view bottom two"}</button>}
          {privateView && <button className="text-button" onClick={() => { setPrivateView(null); setPrivateProgress(""); }}>Hide private view</button>}
          <Link className="button secondary" href="/play">Play against bots</Link>
        </div></div>}
        {privateProgress && <p role="status" className="notice">{privateProgress}</p>}
        {game.pendingResolution && <p role="status" className="notice">Waiting for FHE processing / public decryption · request {game.pendingResolution.requestId.toString()}. This read-only client will synchronize after another authorized client resolves the action.</p>}
        {view.revealProgress && <div className="reveal-progress"><span>Verified reveal chunks <strong>{view.revealProgress.verified}/{view.revealProgress.total}</strong></span><progress max={Math.max(1, view.revealProgress.total)} value={view.revealProgress.verified} aria-label="Final reveal progress"/></div>}
        <StatusPanel simulated={false} status={stale ? "sync-error" : view.status}/>
        <p className="preview-clock-note">Countdowns interpolate from the confirmed block timestamp and contract deadline. Expiry requires an eligible transaction; this public view never submits timeout or recovery transactions.</p>
      </section>}
    </main><SiteFooter/>
  </div>;
}
