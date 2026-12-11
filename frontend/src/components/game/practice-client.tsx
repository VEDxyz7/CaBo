"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { Selection } from "@/game/types";
import type { PracticeAction, PracticeConfig } from "@/game/practice/types";
import { projectPractice, practiceTargets } from "@/game/practice/projection";
import { usePracticeMatch } from "@/game/practice/use-practice";
import { playCue } from "@/game/practice/sound";
import { GameTable, isSelectable } from "./game-table";
import { PlayingCard } from "./playing-card";
import { Results } from "./results";
import { Icon } from "../ui/icon";
import { Modal } from "../ui/modal";
import { BrandMark } from "../ui/brand-mark";

const phaseTitles:Record<string,string>={
 INITIAL_PEEK:'Remember your bottom two',AWAITING_DECISION:'Keep it or discard it',
 CARD_POWER:'Card power',NORMAL_SNAP:'Snap window',AWAITING_SNAP_TRANSFER:'Choose a card to transfer',
 CABO_DECISION:'Call CABO or continue',FINAL_SNAP:'Final snaps',FINAL_REVEAL:'Revealing cards',FINISHED:'Final scores',
};

export function PracticeClient() {
  const match = usePracticeMatch();
  const { game, now, error, start, act, exit } = match;
  const [config, setConfig] = useState<PracticeConfig>({ bots: 3, difficulty: "medium", timers: "casual", name: "You" });
  const [picks, setPicks] = useState<{ revision: number; selections: Selection[] }>({ revision: -1, selections: [] });
  const [confirm, setConfirm] = useState<"restart" | "exit" | null>(null);
  const [history, setHistory] = useState(false);
  const [volume, setVolume] = useState(0);
  const audio = useRef<AudioContext | null>(null);
  const lastSound = useRef({ gameId: "", eventId: 0 });
  const selections = picks.revision === game?.revision ? picks.selections : [];
  const latest = game?.events.at(-1);
  useEffect(() => {
    if (!game || !latest) return;
    const since = lastSound.current.gameId === game.id ? lastSound.current.eventId : 0;
    const fresh = game.events.filter(event => event.id > since);
    const cue = fresh.find(event => event.kind === "cabo") ?? fresh.at(-1);
    if (cue && audio.current) playCue(audio.current, cue.kind, volume / 100);
    lastSound.current = { gameId: game.id, eventId: latest.id };
  }, [game, latest, volume]);
  useEffect(() => () => { void audio.current?.close(); }, []);
  function changeVolume(value: number) {
    setVolume(value);
    if (value > 0 && typeof window.AudioContext !== "undefined") {
      audio.current ??= new AudioContext();
      void audio.current.resume().then(() => { if (audio.current) playCue(audio.current, "turn", value / 100); }).catch(() => {});
    }
  }
  const send = (action: PracticeAction) => { act(0, action); setPicks({ revision: -1, selections: [] }); };
  if (!game) return <div className="practice-page practice-setup-page"><PracticeHeader/><main className="practice-setup" id="main-content">
    <div className="practice-setup-copy"><h1>Play CABO</h1><p>Choose your opponents and play a full game against bots.</p><div className="setup-card-fan" aria-hidden="true"><PlayingCard card={{ visibility: "public", identity: { rank: "K", suit: "hearts" } }} size="large"/><PlayingCard card={{ visibility: "hidden" }} size="large"/><PlayingCard card={{ visibility: "public", identity: { rank: "7", suit: "spades" } }} size="large"/></div><p className="setup-mode">Local practice · No wallet required</p><p className="practice-disclaimer">Cards and bot decisions stay on this device. Practice is not encrypted or connected to the blockchain.</p></div>
    <form className="practice-config" onSubmit={event => { event.preventDefault(); start(config); }}><h2>Your game</h2>
      <label className="field-label" htmlFor="practice-name">Your name</label><input id="practice-name" maxLength={24} value={config.name} onChange={event => setConfig({ ...config, name: event.target.value })}/>
      <fieldset><legend>Number of bots</legend><div className="practice-options">{([1, 2, 3] as const).map(bots => <button type="button" className={config.bots === bots ? "option-button selected" : "option-button"} key={bots} aria-pressed={config.bots === bots} onClick={() => setConfig({ ...config, bots })}>{bots} {bots === 1 ? "bot" : "bots"}<small>{bots + 1} players</small></button>)}</div></fieldset>
      <fieldset><legend>Bot difficulty</legend><div className="practice-options">{(["easy", "medium", "hard"] as const).map(difficulty => <button type="button" className={config.difficulty === difficulty ? "option-button selected" : "option-button"} key={difficulty} aria-pressed={config.difficulty === difficulty} onClick={() => setConfig({ ...config, difficulty })}>{difficulty}<small>{difficulty === "easy" ? "Short memory" : difficulty === "medium" ? "Balanced" : "Strong memory"}</small></button>)}</div></fieldset>
      <fieldset><legend>Clock style</legend><div className="practice-options timer-options">{(["casual", "standard"] as const).map(timers => <button type="button" className={config.timers === timers ? "option-button selected" : "option-button"} key={timers} aria-pressed={config.timers === timers} onClick={() => setConfig({ ...config, timers })}>{timers === "casual" ? "Take your time" : "Standard clocks"}<small>{timers === "casual" ? "Untimed human decisions · pass snaps early" : "15 / 40 / 15 / 5 / 10 / 60 seconds"}</small></button>)}</div></fieldset>
      <button className="button primary large-button practice-start" type="submit"><Icon name="layers"/>Start game</button><p className="practice-config-note">Bots use only the cards they have seen.</p>
    </form></main></div>;

  const view = projectPractice(game, now);
  const targets = practiceTargets(game, selections);
  const acting = game.activeSeat === 0;
  const humanTransfer = game.phase === "AWAITING_SNAP_TRANSFER" && game.transfer?.snapper === 0;
  const snapWindow = game.phase === "NORMAL_SNAP" || game.phase === "FINAL_SNAP";
  const powerSelecting = acting && game.phase === "CARD_POWER" && game.power?.stage === "select";
  const targetCount = powerSelecting && ["J", "Q"].includes(game.power!.rank) ? 2 : 1;
  const canConfirm = selections.length === targetCount;
  function select(selection: Selection) {
    if (!isSelectable(`${selection.seat}:${selection.slot}`, targets, selections)) return;
    const previous = selections.findIndex(s => s.instanceId === selection.instanceId);
    setPicks({ revision: game!.revision, selections: previous >= 0 ? selections.slice(0, previous) : selections.length >= targetCount ? [selection] : [...selections, selection] });
  }
  function confirmSelection() {
    if (!canConfirm) return;
    if (snapWindow) send({ type: "snap", target: selections[0], version: game!.discardVersion });
    else if (humanTransfer) send({ type: "transfer", target: selections[0] });
    else if (powerSelecting) send({ type: "power", targets: selections });
    else send({ type: "replace", target: selections[0] });
  }
  const thinkingSeat = humanTransfer ? 0 : game.phase === "AWAITING_SNAP_TRANSFER" ? game.transfer!.snapper : ["AWAITING_DRAW", "AWAITING_DECISION", "CARD_POWER", "CABO_DECISION"].includes(game.phase) ? game.activeSeat : null;
  const recentNotice = latest && now - game.phaseStartedAt < 5000;
  const caboAnnouncement = game.events.find(event => event.kind === "cabo");
  return <div className="practice-page practice-in-match"><PracticeHeader><span className="practice-header-mode">Local practice <span>· {game.config.difficulty} · {game.config.timers}</span></span><div className="practice-header-actions"><label className="sound-control" title="Sound effects volume"><Icon name="settings" size={15}/><span>Sound</span><input type="range" aria-label="Sound effects volume" min="0" max="100" value={volume} onChange={event => changeVolume(Number(event.target.value))}/></label><button className="text-button" onClick={() => setConfirm("restart")}>Restart</button><button className="text-button" onClick={() => setConfirm("exit")}>Exit</button></div></PracticeHeader>
    <main className="practice-match" id="main-content">{caboAnnouncement && <div key={`${game.id}-${caboAnnouncement.id}`} className="cabo-announcement" role="status"><span aria-hidden="true">◇</span><strong>CABO</strong><p>{game.players[game.caboCaller!].name} called it. One final turn for everyone else.</p></div>}<header className="practice-turnbar"><div><span className="eyebrow">{game.caboCaller !== null ? `CABO · ${game.players[game.caboCaller].name}` : `TURN ${game.turn || "—"}`}</span><h1>{game.phase === "AWAITING_DRAW" ? acting ? "Your turn" : `${game.players[game.activeSeat].name}’s turn` : phaseTitles[game.phase] ?? view.title}</h1></div>{thinkingSeat !== null && thinkingSeat !== 0 && <div className="bot-thinking" role="status"><span className="thinking-dots"><i/><i/><i/></span>{game.players[thinkingSeat].name} is thinking</div>}<div className="practice-clock" role="timer" aria-label={game.deadline === null ? "No time limit" : `${view.remaining} seconds remaining`}><Icon name="clock"/>{game.phase === "FINISHED" ? <span>Complete<small>final scores</small></span> : game.deadline === null ? <span>Untimed<small>casual mode</small></span> : <span className={view.remaining <= 5 ? "urgent-text" : ""}>{Math.floor(view.remaining / 60)}:{String(view.remaining % 60).padStart(2, "0")}<small>{game.phase === "AWAITING_SNAP_TRANSFER" ? "transfer selection" : game.phase === "FINAL_SNAP" ? "final snaps" : "remaining"}</small></span>}</div></header>
      <div className="practice-table-shell"><GameTable view={view} selections={selections} targets={targets} onSelect={targets.length ? select : undefined} onDraw={acting && game.phase === "AWAITING_DRAW" ? () => send({ type: "draw" }) : undefined}/>

      </div>
      {view.results ? <Results view={view} onRematch={() => start(game.config)} onExit={exit}/> : <section className="practice-action-dock" aria-label="Gameplay actions"><div className="practice-instruction"><p>{view.instruction}</p>{selections.length > 0 && <span className="selection-hint">{selections.length}/{targetCount} selected · {selections.map(t => `${game.players[t.seat].name} #${t.slot + 1}`).join(" + ")}</span>}</div><div className="practice-buttons">
        {game.phase === "INITIAL_PEEK" && !game.players[0].ready && <button className="button primary" onClick={() => send({ type: "ready" })}>Ready · hide my cards</button>}
        {acting && game.phase === "AWAITING_DRAW" && <button className="button primary" onClick={() => send({ type: "draw" })}><Icon name="layers"/>Draw a card</button>}
        {acting && game.phase === "AWAITING_DECISION" && <button className="button secondary" onClick={() => send({ type: "discard" })}>Discard drawn card</button>}
        {(snapWindow && game.discards.length > 0 || humanTransfer || powerSelecting || acting && game.phase === "AWAITING_DECISION") && <button className={`button ${snapWindow ? "snap-button" : "primary"}`} disabled={!canConfirm} onClick={confirmSelection}>{snapWindow ? "Snap selected card" : humanTransfer ? "Transfer selected card" : powerSelecting ? game.power!.rank === "J" ? "Blind swap selected pair" : "Peek at selection" : "Replace selected card"}</button>}
        {acting && game.phase === "CARD_POWER" && <>
          {game.power?.stage === "queen" && <button className="button primary" onClick={() => send({ type: "finish-power", swap: true })}>Swap this pair</button>}
          <button className="button secondary" onClick={() => send({ type: "finish-power" })}>{game.power?.stage === "select" ? "Skip power" : game.power?.stage === "queen" ? "Keep this pair" : "Done · hide the card"}</button>
        </>}
        {snapWindow && game.config.timers === "casual" && <button className="button secondary" disabled={now - game.phaseStartedAt < 1500 || !match.botsSettled} onClick={() => send({ type: "pass-snaps" })}>{game.phase === "FINAL_SNAP" ? "Finish & reveal" : "Finish snap window"}</button>}
        {acting && game.phase === "CABO_DECISION" && <>{game.caboCaller === null && <button className="button primary cabo-button" onClick={() => send({ type: "call-cabo" })}>Call CABO</button>}<button className="button secondary" onClick={() => send({ type: "continue" })}>Continue</button></>}
        {selections.length > 0 && <button className="text-button" onClick={() => setPicks({ revision: -1, selections: [] })}>Cancel selection</button>}
        {game.phase === "FINAL_REVEAL" && <span className="reveal-status">Revealing {view.revealProgress?.verified}/{view.revealProgress?.total} cards…</span>}
        {game.phase === "INITIAL_PEEK" && game.players[0].ready && <span className="muted">Waiting for the bots…</span>}
      </div></section>}
      {error && <p className="practice-error" role="alert">{error}</p>}
      <div className={`practice-notice ${latest ? `notice-${latest.kind}` : ""}`} role="status" key={latest?.id}><span aria-hidden="true">{latest?.kind === "cabo" ? "◇" : latest?.kind === "incorrect" ? "＋2" : latest?.kind === "correct" ? "✓" : "·"}</span>{recentNotice || !snapWindow ? latest?.text : "Snap window open"}</div>
      <div className="practice-bottom"><span>Local practice · {game.id}</span><button className="text-button" aria-expanded={history} onClick={() => setHistory(!history)}>Table history {history ? "−" : "+"}</button></div>
      {history && <ol className="activity-feed practice-history" aria-label="Gameplay history">{[...game.events].reverse().map(event => <li key={event.id}><span className="activity-dot"/>{event.text}</li>)}</ol>}
    </main>
    {confirm && <Modal title={confirm === "restart" ? "Start a fresh match?" : "Leave this match?"} onClose={() => setConfirm(null)}><p className="muted">{confirm === "restart" ? "New random cards and a new starter. Your current match will end." : "This local match is kept only in this tab. Leaving ends the match."} Standard clocks continue while this dialog is open.</p><div className="modal-actions"><button className="button secondary" onClick={() => setConfirm(null)}>Keep playing</button><button className="button primary" onClick={() => { if (confirm === "restart") start(game.config); else exit(); setConfirm(null); }}>{confirm === "restart" ? "Restart match" : "Exit to setup"}</button></div></Modal>}
  </div>;
}

function PracticeHeader({ children }: { children?: React.ReactNode }) {
  return <header className="practice-header"><a className="skip-link" href="#main-content">Skip to game controls</a><Link className="brand" href="/" aria-label="CABO home"><BrandMark className="practice-brand-emblem"/>CABO</Link>{children ?? <><Link className="text-link" href="/how-to-play">How to play</Link><Link className="text-link" href="/live">On-chain status</Link></>}</header>;
}
