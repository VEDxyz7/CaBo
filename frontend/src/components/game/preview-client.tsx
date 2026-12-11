"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { SCENARIOS, getScenario, initialFrame, projectFrame } from "@/game/adapters/preview";
import { PHASE_LABELS, type PreviewAction, type Selection } from "@/game/types";
import { SiteHeader } from "../layout/site-header";
import { Icon } from "../ui/icon";
import { Modal } from "../ui/modal";
import { GameTable, isSelectable } from "./game-table";
import { Countdown } from "./countdown";
import { StatusPanel } from "./status-panel";
import { Results } from "./results";

export function PreviewClient({ initialScenario = "four" }: { initialScenario?: string }) {
  const router = useRouter();
  const [scenarioId, setScenarioId] = useState(getScenario(initialScenario).id);
  const [frameId, setFrameId] = useState(initialFrame(initialScenario));
  const [history, setHistory] = useState<string[]>([]);
  const [viewer, setViewer] = useState(0);
  const [selections, setSelections] = useState<Selection[]>([]);
  const [confirmation, setConfirmation] = useState<PreviewAction | null>(null);
  const [running, setRunning] = useState(true);
  const [activityOpen, setActivityOpen] = useState(false);
  const scenario = getScenario(scenarioId);
  const view = projectFrame(scenarioId, frameId, viewer, history);
  const choice = view.actions.find(action => action.targets);
  const targets = choice?.actor === viewer ? choice.targets ?? [] : [];
  const groups = [...new Set(SCENARIOS.map(item => item.group))];
  function loadScenario(id: string) {
    const next = getScenario(id);
    setScenarioId(next.id); setFrameId(initialFrame(next.id)); setHistory([]); setSelections([]); setViewer(0); setConfirmation(null);
    window.history.replaceState(null, "", `/preview?scenario=${next.id}`);
  }
  function advance(action: PreviewAction) {
    setConfirmation(null); setSelections([]);
    if (action.next === "$lobby") { router.push("/lobby"); return; }
    if (action.next.startsWith("$scenario:")) { loadScenario(action.next.slice("$scenario:".length)); return; }
    if (action.next === "$explore") { loadScenario("four"); return; }
    setHistory(previous => [...previous, frameId]); setFrameId(action.next);
  }
  function select(selection: Selection) {
    if (!isSelectable(`${selection.seat}:${selection.slot}`, targets, selections)) return;
    setSelections(previous => { const index = previous.findIndex(item => item.instanceId === selection.instanceId); return index >= 0 ? previous.slice(0, index) : [...previous, selection]; });
  }
  function switchViewer(seat: number) { setViewer(seat); setSelections([]); setConfirmation(null); }
  const drawAction = view.actions.find(action => action.id === "draw" && action.actor === viewer);
  const needsActor = view.actions.some(action => action.actor !== undefined && action.actor !== viewer);
  return <div className="game-page"><a className="skip-link" href="#game-content">Skip to game controls</a><SiteHeader compact/>
    <div className="preview-banner"><span className="mode-pill"><span className="status-dot"/> Developer preview</span><p>Scripted examples. No transactions. No cryptographic security.</p><Link href="/live">View integration status</Link></div>
    <main className="game-workspace" id="game-content">
      <aside className="preview-sidebar"><div className="sidebar-heading"><Icon name="settings"/><h2>Scenarios</h2></div><p>Prepared game states for testing.</p>
        <label className="field-label" htmlFor="scenario">Explore a scenario</label><select id="scenario" value={scenarioId} onChange={event => loadScenario(event.target.value)}>{groups.map(group => <optgroup key={group} label={group}>{SCENARIOS.filter(item => item.group === group).map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</optgroup>)}</select>
        <p className="scenario-description">{scenario.description}</p>
        <label className="field-label" htmlFor="perspective">Your perspective</label><select id="perspective" value={viewer} onChange={event => switchViewer(Number(event.target.value))}>{view.players.map(player => <option value={player.seat} key={player.seat}>{player.name} · seat {player.seat + 1}</option>)}</select>
        <div className="perspective-note"><Icon name="eye"/><p>Only this player’s permitted views are shown. Switching clears selections and private display state.</p></div>
        <div className="sidebar-divider"/><div className="preview-options"><label><input type="checkbox" checked={running} onChange={event => setRunning(event.target.checked)}/> Run preview clock</label><button className="text-button" onClick={() => loadScenario(scenarioId)}><Icon name="refresh" size={15}/> Restart scenario</button></div>
        <div className="sidebar-bottom"><Link href="/how-to-play"><Icon name="help"/> Learn the rules</Link></div>
      </aside>
      <div className="game-main"><header className="table-toolbar"><div><div className="room-meta"><span>{view.gameId}</span><span className="room-separator">/</span><span><Icon name="users" size={14}/>{view.players.length} players</span></div></div><div className="phase-and-clock"><span className="phase-label">{PHASE_LABELS[view.phase]}</span><Countdown key={`${scenarioId}:${frameId}`} resetKey={`${scenarioId}:${frameId}`} remaining={view.remaining} duration={view.duration} paused={view.paused || view.phase === "FINISHED"} running={running}/></div></header>
        <GameTable view={view} selections={selections} targets={targets} onSelect={choice && targets.length ? select : undefined} onDraw={drawAction ? () => advance(drawAction) : undefined}/>
        {view.outcome && <div className={`outcome-badge outcome-${view.outcome}`} key={`${frameId}-outcome`} role="status"><Icon name={view.outcome === "incorrect" ? "info" : "spark"}/>{view.outcome === "cabo" ? "CABO called · the final round begins" : view.outcome === "correct" ? "Correct snap · prepared outcome" : "Incorrect snap · prepared outcome"}</div>}
        {view.results ? <Results view={view}/> : <section className="action-dock" aria-labelledby="action-title"><div className="action-copy"><span className="eyebrow">{view.phase === "AWAITING_SNAP_TRANSFER" ? "TRANSFER SELECTION" : view.activeSeat === viewer ? "Your turn" : `${view.players[view.activeSeat].name.toUpperCase()}'S TURN`}</span><h1 id="action-title">{view.title}</h1><p>{view.instruction}</p></div><div className="action-controls">
          {view.actions.map(action => { const allowed = action.actor === undefined || action.actor === viewer; const selectedEnough = !action.targets || selections.length === action.targets.length; return <button className={`button ${action.style === "secondary" ? "secondary" : action.style === "danger" ? "danger" : "primary"}`} key={action.id} disabled={!allowed || !selectedEnough} onClick={() => action.targets ? setConfirmation(action) : advance(action)}>{action.id === "draw" && <Icon name="layers"/>}{action.id === "cabo" && <span className="button-diamond" aria-hidden="true">◇</span>}{action.label}</button>; })}
          {selections.length > 0 && <button className="text-button" onClick={() => setSelections([])}>Clear selection</button>}
          {needsActor && viewer !== 0 && <button className="text-button" onClick={() => switchViewer(0)}>Switch to Alex to try this move</button>}
          {choice && choice.actor === viewer && <small className="selection-hint">{selections.length}/{choice.targets?.length} selected · highlighted slots are scripted targets</small>}
        </div></section>}
        {view.revealProgress && <div className="reveal-progress"><span>Reveal progress <strong>{view.revealProgress.verified}/{view.revealProgress.total} chunks</strong></span><progress max={view.revealProgress.total} value={view.revealProgress.verified} aria-label="Final reveal progress"/></div>}
        <div className="table-bottom"><StatusPanel status={view.status}/><button className="text-button activity-toggle" onClick={() => setActivityOpen(!activityOpen)} aria-expanded={activityOpen}><Icon name="layers" size={15}/> Table activity {activityOpen ? "−" : "+"}</button></div>
        {activityOpen && <ol className="activity-feed" aria-label="Gameplay activity">{view.activity.map((item, index) => <li key={`${frameId}-${index}`}><span className="activity-dot"/>{item}</li>)}</ol>}
        <p className="preview-clock-note">Preview clocks are presentation only. Expiry never invents a result; use the scripted controls. Live clocks must follow confirmed contract deadlines.</p>
      </div>
    </main>
    {confirmation && <Modal title="Confirm your selection" onClose={() => setConfirmation(null)}><p className="muted">{confirmation.label}. This advances a prepared example, with no wallet request or transaction.</p><ul className="confirmation-targets">{selections.map(selection => <li key={selection.instanceId}><Icon name="layers"/>{view.players[selection.seat].name} · slot {selection.slot + 1}<span>Selected card stays private until a permitted reveal.</span></li>)}</ul><div className="modal-actions"><button className="button secondary" onClick={() => setConfirmation(null)}>Cancel</button><button className="button primary" onClick={() => advance(confirmation)}>Confirm preview action</button></div></Modal>}
  </div>;
}
