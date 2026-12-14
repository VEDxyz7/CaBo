"use client";
import Link from "next/link";
import { formatUnits } from "ethers";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { MultiplayerSession, MULTIPLAYER_PROGRESS } from "@/game/live/session";
import { mockTokenSettlement, multiplayerChoices, validTargets, type MultiplayerChoice } from "@/game/adapters/multiplayer-actions";
import { projectLiveGame } from "@/game/adapters/live-view";
import { subscribeGameEvents } from "@/lib/web3/contracts";
import { readLiveConfig } from "@/lib/web3/config";
import type { ConnectedWallet } from "@/lib/web3/wallet";
import type { Selection } from "@/game/types";
import { PHASE_LABELS } from "@/game/types";
import { SiteHeader } from "../layout/site-header";
import { SiteFooter } from "../layout/site-footer";
import { shortAddress } from "../layout/wallet-control";
import { Modal } from "../ui/modal";
import { GameTable, isSelectable } from "./game-table";
import { LiveClock } from "./live-clock";
import { Results } from "./results";

export function MultiplayerClient({ wallet }: { wallet: ConnectedWallet }) {
  const [session, setSession] = useState<MultiplayerSession | null>(null);
  useEffect(() => {
    const next = new MultiplayerSession(wallet);
    let active = true;
    void Promise.resolve().then(() => { if (active) setSession(next); });
    return () => { active = false; next.dispose(); };
  }, [wallet]);
  return session && session.wallet === wallet ? <MultiplayerTable key={`${wallet.address}:${wallet.info.uuid}`} session={session}/> : <p role="status">Connecting your Sepolia table…</p>;
}
export function MultiplayerTable({ session }: { session: MultiplayerSession }) {
  const state = useSyncExternalStore(session.subscribe, session.getSnapshot, session.getSnapshot);
  const [capacity, setCapacity] = useState(4);
  const [inputId, setInputId] = useState("");
  const [loadedId, setLoadedId] = useState("");
  const [selections, setSelections] = useState<Selection[]>([]);
  const [selectedAction, setSelectedAction] = useState<MultiplayerChoice | null>(null);
  const [confirmation, setConfirmation] = useState<MultiplayerChoice | null>(null);
  const [automatic, setAutomatic] = useState(true);
  const [tokenConfirmation, setTokenConfirmation] = useState<"mint" | "operator" | null>(null);
  const [formError, setFormError] = useState("");
  const { game } = state;
  const enabled = Boolean(state.capability?.enabled);
  const mockMode = state.capability?.mode === "mock-token";
  const demoStake = formatUnits(state.capability?.stakeBaseUnits ?? 0n, 6);
  const blocked = state.busy || state.stale || !enabled || session.hasPendingTransaction();
  const remember = useCallback((id: string) => {
    setLoadedId(id); setInputId(id); setSelections([]); setSelectedAction(null);
    window.history.replaceState(null, "", `/live?game=${id}`);
    try { localStorage.setItem("cabo-live-game", id); } catch { /* URL remains a refresh reference. */ }
  }, []);
  useEffect(() => {
    let active = true;
    void session.check().then(() => {
      if (!active) return;
      try {
        const id = new URLSearchParams(window.location.search).get("game") ?? (window.location.pathname === "/live" ? localStorage.getItem("cabo-live-game") : null);
        if (id && /^[1-9]\d{0,30}$/.test(id)) remember(id);
      } catch { /* Public lobby controls remain available. */ }
    });
    return () => { active = false; };
  }, [session, remember]);
  useEffect(() => {
    if (!loadedId) return;
    let active = true, refreshing = false;
    const refresh = async () => {
      if (!active || refreshing) return;
      refreshing = true;
      try { await session.refresh(BigInt(loadedId)); if (active && automatic) await session.automaticTimeout(); } catch { /* Session renders sanitized error and keeps polling. */ }
      finally { refreshing = false; }
    };
    void refresh();
    let stop: (() => Promise<void>) | undefined;
    void subscribeGameEvents(session.wallet.provider, readLiveConfig({}).gameAddress!, BigInt(loadedId), () => void refresh()).then(value => { if (active) stop = value; else void value(); }).catch(() => {});
    const timer = window.setInterval(() => void refresh(), 12_000);
    const online = () => void refresh(); const offline = () => session.offline();
    window.addEventListener("online", online); window.addEventListener("offline", offline);
    return () => { active = false; window.clearInterval(timer); window.removeEventListener("online", online); window.removeEventListener("offline", offline); void stop?.(); };
  }, [loadedId, session, automatic]);
  const choices = game ? multiplayerChoices(game, session.wallet.address) : [];
  const settlement = game && mockMode ? mockTokenSettlement(game, session.wallet.address) : null;
  const currentChoice = choices.find(choice => choice.id === selectedAction?.id);
  const groups = game && currentChoice ? validTargets(game, session.wallet.address, currentChoice, selections) : [];
  const contextKey = game ? `${game.gameId}:${game.phase}:${game.activeSeat}:${game.discardVersion}:${game.seats.flatMap(seat => seat.slots.map(slot => `${seat.seat}:${slot.slot}:${slot.instanceId}`)).join()}` : "";
  const [selectionContext, setSelectionContext] = useState("");
  const effectiveSelections = selectionContext === contextKey ? selections : [];
  const view = game ? projectLiveGame(game, session.wallet.address, state.privateCards, true) : null;
  async function execute(choice: MultiplayerChoice) {
    if (blocked) return;
    setConfirmation(null);
    await session.act(choice.id, effectiveSelections);
    setSelections([]); setSelectedAction(null);
  }
  function choose(choice: MultiplayerChoice) {
    setSelectedAction(choice); setSelections([]); setSelectionContext(contextKey);
    if (!choice.targets) setConfirmation(choice);
  }
  function select(selection: Selection) {
    if (blocked || !isSelectable(`${selection.seat}:${selection.slot}`, groups, effectiveSelections)) return;
    setSelectionContext(contextKey);
    setSelections(previous => {
      const index = previous.findIndex(item => item.seat === selection.seat && item.slot === selection.slot);
      return index >= 0 ? previous.slice(0, index) : [...effectiveSelections, selection];
    });
  }
  return <div className="page-shell"><a className="skip-link" href="#multiplayer-content">Skip to multiplayer controls</a><SiteHeader wallet/>
    <main className="live-main" id="multiplayer-content"><div className="page-intro"><h1>Live multiplayer</h1><p>Play with two to four players using valueless mock cUSDT on Sepolia. Sepolia test ETH pays gas.</p></div>
      <div className="live-summary"><div><span className="mode-pill">{enabled ? mockMode ? "Live · Sepolia test-token demo" : "Live · non-wagering" : "Deployment compatibility required"}</span><h2>{enabled ? "Take your seat" : "Interactive interface prepared"}</h2><p>{state.capability?.reason ?? "Verifying the configured Sepolia game and mock-token contracts…"}</p><Link className="button secondary" href="/play">Play local practice</Link></div><dl><div><dt>Your wallet</dt><dd>{shortAddress(session.wallet.address)} · Sepolia</dd></div><div><dt>Table</dt><dd>Demo preset · 2–4 players</dd></div><div><dt>Synchronization</dt><dd>{game ? `Block ${game.blockNumber}${state.stale ? " · stale" : ""}` : "No game loaded"}</dd></div></dl></div>
      {mockMode && <section className="readonly-panel" aria-label="Test-token setup"><div><span className="eyebrow">Mock tokens · no real-money value</span><h2>Prepare your demo wallet</h2><p>Each seat uses {game?.stake ? formatUnits(game.stake, 6) : demoStake} mock cUSDT. Mint and wrap free test tokens, then authorize this demo game for one hour. There is no purchase, redemption, bridge or cash-out.</p><div className="action-controls"><button className="button secondary" disabled={blocked} onClick={() => setTokenConfirmation("mint")}>Get 5 demo cUSDT</button><button className="button secondary" disabled={blocked} onClick={() => setTokenConfirmation("operator")}>Authorize demo game · 1 hour</button><button className="button secondary" disabled={state.busy || !enabled} onClick={() => void session.viewDemoBalance()}>View private demo balance</button></div></div><dl><div><dt>Operator approval · last check</dt><dd>{state.demo?.operatorApproved === undefined ? "Not checked" : state.demo.operatorApproved ? "Authorized" : "Needed before joining"}</dd></div><div><dt>Last decrypted demo balance</dt><dd>{state.demo?.balance === undefined ? "Hidden" : `${formatUnits(state.demo.balance, 6)} mock cUSDT`}</dd></div></dl></section>}
      <section className="readonly-panel" aria-label="Multiplayer lobby"><div><h2>Create or join a table</h2><fieldset className="capacity-field"><legend className="field-label">Seats at the table</legend><div className="capacity-buttons">{[2, 3, 4].map(count => <button type="button" key={count} aria-pressed={capacity === count} disabled={state.busy} onClick={() => setCapacity(count)}>{count} players</button>)}</div></fieldset>
        <button className="button primary" disabled={blocked} onClick={() => { void session.create(capacity).then(id => { if (id !== null) remember(String(id)); }); }}>Create multiplayer lobby</button>
        <form onSubmit={event => {
          event.preventDefault();
          if (!/^[1-9]\d{0,30}$/.test(inputId)) { setFormError("Enter a positive numeric game ID."); return; }
          setFormError(""); session.clearPrivate(); remember(inputId);
        }}><label className="field-label" htmlFor="multiplayer-game-id">Game ID</label><div className="inline-form"><input id="multiplayer-game-id" inputMode="numeric" value={inputId} disabled={state.busy} onChange={event => setInputId(event.target.value)}/><button className="button secondary" disabled={state.busy}>Open table</button></div><small>Open the same game ID on every player’s wallet.</small></form>
        {formError && <p role="alert" className="notice error-notice">{formError}</p>}
      </div><div className="lobby-seats">{game ? Array.from({ length: game.maxPlayers }, (_, seat) => {
        const player = game.seats.find(player => player.seat === seat);
        return <div className={`lobby-seat ${player ? "occupied" : ""}`} key={seat}><span className={`avatar avatar-${seat}`}>{seat + 1}</span><div><strong>{player ? shortAddress(player.wallet) : "Open seat"}</strong><small>{player?.ready ? "Ready" : player && (game.stake ?? 0n) > 0n ? ({ 0: "Unfunded", 1: "Funding proof pending", 2: "Funded · test tokens", 3: "Funding rejected", 4: "Test tokens returned" }[player.fundingStatus ?? 0] ?? "Unknown funding status") : player ? "Occupied seat" : "Waiting for a player"}</small></div></div>;
      }) : <p>Choose a game ID or create a new table after deployment verification.</p>}</div></section>
      <div className="operation-status" role="status"><span>{MULTIPLAYER_PROGRESS[state.stage]}{state.demo?.step && <small>Test-token step: {state.demo.step}</small>}</span>{state.busy && <span className="spinner" aria-hidden="true"/>}</div>
      {state.txHash && <p className="notice">Transaction: <a href={`https://sepolia.etherscan.io/tx/${state.txHash}`} target="_blank" rel="noreferrer">{state.txHash.slice(0, 12)}…</a></p>}
      {state.error && <p role="alert" className="notice error-notice">{state.error}</p>}
      {session.hasPendingTransaction() && <button className="button secondary" disabled={state.busy} onClick={() => void session.recoverTransaction().then(() => { const restored = session.getSnapshot().game; if (restored) remember(String(restored.gameId)); })}>Recover submitted transaction</button>}
      {game && view && <section className="game-main" aria-label="Interactive Sepolia table"><header className="table-toolbar"><div className="room-meta">Game {view.gameId} · {view.players.length} players</div><div className="phase-and-clock"><span>{PHASE_LABELS[game.phase]}</span><LiveClock key={`${game.gameId}:${game.blockNumber}`} game={game} stale={state.stale}/></div></header>
        {game.seats.length > 0 && <GameTable view={view} selections={effectiveSelections} targets={groups} onSelect={currentChoice?.targets && !blocked ? select : undefined} onDraw={!blocked && choices.some(choice => choice.id === "draw") ? () => choose(choices.find(choice => choice.id === "draw")!) : undefined}/>}
        {view.results ? <><Results view={view}/>{settlement && <section className="readonly-panel" aria-label="Mock-token payouts"><div><h2>{state.stale ? "Synchronize payout status" : settlement.complete ? "Mock-token payouts complete" : settlement.payouts.some(payout => payout.status === "unknown") ? "Payout status unavailable" : "Game finished · mock-token claims pending"}</h2><p>Payouts use valueless mock cUSDT. Finishing the game makes them available; each winner must claim separately and confirm the Sepolia transaction.</p>{settlement.own?.status === "claimed" && <p>Your mock-cUSDT payout is confirmed. Use View private demo balance to check your balance.</p>}{settlement.own?.status === "available" && <p>Your payout is available. Choose Claim demo tokens and confirm it in your wallet.</p>}<div className="action-controls">{choices.map(choice => <button className="button secondary" key={choice.id} disabled={blocked} onClick={() => choose(choice)}>{choice.label}</button>)}</div></div><dl>{settlement.payouts.map(payout => <div key={payout.seat}><dt>{view.players.find(player => player.seat === payout.seat)?.name ?? `Seat ${payout.seat + 1}`} payout</dt><dd>{payout.amount === undefined ? "On-chain allocation" : `${formatUnits(payout.amount, 6)} mock cUSDT`} · {payout.status === "claimed" ? "Claim confirmed" : payout.status === "available" ? "Available · claim required" : "Status unavailable"}</dd></div>)}</dl></section>}<button className="button primary" disabled={state.busy || session.hasPendingTransaction()} onClick={() => {
          if (state.busy || session.hasPendingTransaction()) return;
          session.returnToLobby(); setLoadedId(""); setInputId(""); setSelections([]); setSelectedAction(null); setConfirmation(null);
          window.history.replaceState(null, "", "/lobby?live=1");
          try { localStorage.removeItem("cabo-live-game"); } catch { /* Public URL is already reset. */ }
        }}>Return to multiplayer lobby</button></> : <div className="action-dock"><div className="action-copy"><h2>{view.title}</h2><p>{view.instruction}</p></div><div className="action-controls">{choices.map(choice => <button key={choice.id} className="button secondary" disabled={blocked} aria-pressed={choice.targets ? currentChoice?.id === choice.id : undefined} onClick={() => choose(choice)}>{choice.label}</button>)}
          {currentChoice?.targets && <><small>{effectiveSelections.length}/{currentChoice.targets} selected</small><button className="button primary" disabled={blocked || effectiveSelections.length !== currentChoice.targets} onClick={() => setConfirmation(currentChoice)}>Confirm selection</button></>}
        </div></div>}
        {game.phase !== "FINISHED" && game.phase !== "ABANDONED" && <div className="action-controls"><button className="button secondary" disabled={state.busy || state.stale || (!game.drawnCard && !game.liveContext?.visibleAuthorizations?.length)} onClick={() => void session.viewAuthorized()}>View authorized cards privately</button><button className="text-button" onClick={() => session.clearPrivate()}>Hide private cards</button><button className="text-button" disabled={state.busy} onClick={() => void session.refresh(game.gameId).catch(() => {})}>Synchronize now</button></div>}
        {view.revealProgress && <div className="reveal-progress"><span>Verified reveal chunks {view.revealProgress.verified}/{view.revealProgress.total}</span><progress max={Math.max(1, view.revealProgress.total)} value={view.revealProgress.verified} aria-label="Final reveal progress"/></div>}
        <label className="notice"><input type="checkbox" checked={automatic} onChange={event => setAutomatic(event.target.checked)}/> Automatically request eligible expired-phase resolution · Sepolia ETH gas applies</label>
      </section>}
      <p className="preview-clock-note">Moves and deadlines come from confirmed contract state. Wallet/FHE operations can take 5–60 seconds. Refreshing never resubmits a move.</p>
    </main><SiteFooter/>
    {tokenConfirmation && <Modal title="Confirm test-token setup" onClose={() => setTokenConfirmation(null)}><p>{tokenConfirmation === "mint" ? "Mint, approve and wrap 5 freely issued mock cUSDT. Your wallet will confirm each testnet step." : "Authorize the configured demo game to use your mock cUSDT for one hour."} These tokens have no real-money value. Only Sepolia test ETH is used for gas.</p><div className="modal-actions"><button className="button secondary" onClick={() => setTokenConfirmation(null)}>Cancel</button><button className="button primary" disabled={blocked} onClick={() => { const operation = tokenConfirmation; setTokenConfirmation(null); void (operation === "mint" ? session.getDemoTokens() : session.approveDemoOperator()); }}>Confirm test-token setup</button></div></Modal>}
    {confirmation && <Modal title="Confirm multiplayer action" onClose={() => setConfirmation(null)}><p>{confirmation.label}. {mockMode ? "Only valueless mock cUSDT is used in this simulation. " : ""}Your wallet will request a Sepolia transaction; gas is paid in Sepolia test ETH.</p>{effectiveSelections.map(selection => <p key={`${selection.seat}:${selection.slot}`}>Seat {selection.seat + 1}, slot {selection.slot + 1}</p>)}<div className="modal-actions"><button className="button secondary" onClick={() => setConfirmation(null)}>Cancel</button><button className="button primary" disabled={blocked || selectionContext !== contextKey || !choices.some(choice => choice.id === confirmation.id)} onClick={() => void execute(confirmation)}>Confirm action</button></div></Modal>}
  </div>;
}
