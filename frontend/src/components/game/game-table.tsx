import type { GameView, PlayerView, Selection } from "@/game/types";
import { PlayingCard, cardLabel } from "./playing-card";
import { Icon } from "../ui/icon";
export function isSelectable(key: string, groups: readonly (readonly string[])[], selections: readonly Selection[]): boolean {
  if (selections.some(selection => `${selection.seat}:${selection.slot}` === key)) return true;
  return groups[selections.length]?.includes(key) ?? false;
}
function PlayerHand({ player, view, position, selections, targets, onSelect }: { player: PlayerView; view: GameView; position: string; selections: Selection[]; targets: readonly (readonly string[])[]; onSelect?: (selection: Selection) => void }) {
  const local = player.seat === view.viewer && !view.spectator;
  const count = player.slots.filter(slot => slot.occupied).length;
  const active = view.activeSeat === player.seat && !["FINAL_REVEAL", "FINISHED"].includes(view.phase);
  return <section className={`player-seat seat-${position} ${local ? "local-seat" : "opponent-seat"} ${active ? "is-active-player" : ""}`} aria-label={player.name === "You" ? "Your hand" : `${player.name}'s hand`}>
    <div className="player-identity"><span className={`avatar avatar-${player.seat}`} aria-hidden="true">{player.name.slice(0, 1)}</span><div><div className="player-name">{player.name}{local && player.name !== "You" && <span className="you-tag">you</span>}{view.caboCaller === player.seat && <span className="cabo-tag">CABO</span>}</div><span className="player-detail">{count} {count === 1 ? "card" : "cards"}{view.phase === "INITIAL_PEEK" ? player.ready ? " · Ready" : " · Peeking" : active ? view.phase === "AWAITING_SNAP_TRANSFER" ? " · Transferring" : " · Playing" : ""}</span></div>{view.phase === "INITIAL_PEEK" && player.ready && <Icon name="check"/>}</div>
    <div className={`hand-scroll ${player.slots.length > 4 ? "expanded-hand" : ""}`} tabIndex={player.slots.length > 4 ? 0 : undefined} aria-label={player.slots.length > 4 ? `${player.name}'s expanded hand, scroll for more slots` : undefined}>
      <div className="hand-grid">{player.slots.map(slot => {
        const chosen = selections.some(selection => selection.seat === player.seat && selection.slot === slot.slot);
        const eligible = slot.occupied && Boolean(onSelect) && isSelectable(`${player.seat}:${slot.slot}`, targets, selections);
        return <div className="slot-wrap" key={`${player.seat}:${slot.slot}`} data-testid={`slot-${player.seat}-${slot.slot}`}><PlayingCard card={slot.card} occupied={slot.occupied} size={local ? "normal" : "small"} selected={chosen} eligible={eligible} onClick={eligible ? () => onSelect?.({ seat: player.seat, slot: slot.slot, instanceId: slot.instanceId }) : undefined} label={`${player.name}, slot ${slot.slot + 1}: ${slot.occupied ? cardLabel(slot.card) : "Empty slot"}${eligible ? ", selectable" : ""}`} fresh={slot.fresh} slot={slot.slot}/><span className="slot-number" aria-hidden="true">{slot.slot + 1}</span></div>;
      })}</div>
    </div>

  </section>;
}
export function GameTable({ view, selections = [], targets = [], onSelect, onDraw, decorative = false }: { view: GameView; selections?: Selection[]; targets?: readonly (readonly string[])[]; onSelect?: (selection: Selection) => void; onDraw?: () => void; decorative?: boolean }) {
  const opponents = view.players.filter(player => player.seat !== view.viewer).sort((a, b) => ((a.seat - view.viewer + view.players.length) % view.players.length) - ((b.seat - view.viewer + view.players.length) % view.players.length));
  const positions = opponents.length === 1 ? ["north"] : opponents.length === 2 ? ["north-west", "north-east"] : ["west", "north", "east"];
  const local = view.players.find(player => player.seat === view.viewer);
  return <div className={`game-table players-${view.players.length} ${decorative ? "decorative-table" : ""}`}>
    <div className="felt-surface" aria-hidden="true"><div className="felt-inner"/><div className="table-watermark">CABO</div></div>
    {opponents.map((player, index) => <PlayerHand key={player.seat} player={player} view={view} position={positions[index]} selections={selections} targets={targets} onSelect={onSelect}/>)}
    <div className="table-center"><div className="pile-area"><div className="pile-wrap"><div className="deck-stack"><PlayingCard card={{ visibility: "hidden" }} size="normal" onClick={onDraw} label={onDraw ? "Draw a card from the pile" : "Draw pile"}/></div><span className="pile-caption">Draw</span></div><div className="pile-divider"/><div className="pile-wrap"><div className="discard-stack" key={view.discardVersion}><PlayingCard card={view.discard ? { visibility: "public", identity: view.discard } : { visibility: "hidden" }} occupied={view.discard !== null}/></div><span className="pile-caption">Discard</span></div></div>
      {(view.drawn || !decorative) && <div className="drawn-card" aria-label="Private draw area"><PlayingCard key={view.drawn ? `draw-${view.discardVersion}` : "no-draw"} card={view.drawn ?? { visibility: "hidden" }} occupied={Boolean(view.drawn)}/><span><Icon name="eye" size={12}/>{view.drawn?.visibility === "private" ? "Only you can see this" : "Private draw"}</span></div>}
      {view.caboCaller !== undefined && <div className="final-round-pill"><span>◇</span>{view.finalTurns ? `${view.finalTurns} final ${view.finalTurns === 1 ? "turn" : "turns"} left` : "Final round"}</div>}
    </div>
    {local && <PlayerHand player={local} view={view} position="south" selections={selections} targets={targets} onSelect={onSelect}/>}
    {!decorative && <div className="table-corner-note"><Icon name="lock" size={13}/><span>{view.mode === "practice" ? "Local practice · remember what you see" : "Hidden until a permitted view"}</span></div>}
  </div>;
}
