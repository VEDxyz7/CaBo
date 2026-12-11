import type { CardView, Suit } from "@/game/types";
import { CARD_BACK_ART, cardFaceArt } from "@/lib/card-art";
const suits: Record<Suit, { glyph: string; label: string; red: boolean }> = {
  spades: { glyph: "♠", label: "spades", red: false }, clubs: { glyph: "♣", label: "clubs", red: false }, hearts: { glyph: "♥", label: "hearts", red: true }, diamonds: { glyph: "♦", label: "diamonds", red: true },
};
const rankNames: Record<string, string> = { A: "Ace", J: "Jack", Q: "Queen", K: "King" };
const suitPaths:Record<Suit,string>={
  hearts:'M50 91C37 79 4 57 4 32C4 8 34 1 50 23C66 1 96 8 96 32C96 57 63 79 50 91Z',
  diamonds:'M50 3L94 50L50 97L6 50Z',
  spades:'M50 3C35 20 4 43 4 63C4 84 30 94 46 73L40 94H60L54 73C70 94 96 84 96 63C96 43 65 20 50 3Z',
  clubs:'M50 5C26 5 22 31 36 43C13 31 0 49 5 67C10 85 34 89 46 72L40 95H60L54 72C66 89 90 85 95 67C100 49 87 31 64 43C78 31 74 5 50 5Z',
};
function SuitMark({suit}:{suit:Suit}){return <svg viewBox="0 0 100 100" aria-hidden="true"><path d={suitPaths[suit]} fill="currentColor"/></svg>;}
export function cardLabel(card: CardView): string {
  if (card.visibility === "hidden") return "Hidden card";
  return `${rankNames[card.identity.rank] ?? card.identity.rank} of ${suits[card.identity.suit].label}`;
}
interface Props { card: CardView; size?: "small" | "normal" | "large"; selected?: boolean; eligible?: boolean; occupied?: boolean; onClick?: () => void; label?: string; fresh?: boolean; slot?: number }
export function PlayingCard({ card, size = "normal", selected = false, eligible = false, occupied = true, onClick, label, fresh, slot }: Props) {
  const visible = occupied && card.visibility !== "hidden";
  const identity = visible ? card.identity : undefined;
  const suit = identity ? suits[identity.suit] : null;
  const classes = `playing-card card-${size} ${visible ? "is-face-up" : "is-face-down"} ${!occupied ? "is-empty" : ""} ${suit?.red ? "is-red" : ""} ${selected ? "is-selected" : ""} ${eligible ? "is-eligible" : ""} ${fresh ? "is-fresh" : ""}`;
  const content = <>
    {!occupied ? <span className="empty-mark" aria-hidden="true">＋</span> : <span className="card-flipper" aria-hidden="true">
      <span className="card-back-face" style={{backgroundImage:`url(${CARD_BACK_ART})`}}/>
      <span className="card-front-face" style={identity?{backgroundImage:`url(${cardFaceArt(identity,true)})`}:undefined}>{identity && suit && <>
        <span className="card-corner"><b>{identity.rank}</b><SuitMark suit={identity.suit}/></span>
        <span className={`card-pips ${["J", "Q", "K"].includes(identity.rank) ? "court-pips" : ""}`}><span>{suit.glyph}</span>{["J", "Q", "K"].includes(identity.rank) && <b>{identity.rank}</b>}</span>
        <span className="card-corner bottom-corner"><b>{identity.rank}</b><SuitMark suit={identity.suit}/></span>
      </>}</span>
    </span>}
    {selected && <span className="card-selection" aria-hidden="true">✓</span>}
  </>;
  const accessible = label ?? (!occupied ? `Empty slot${slot !== undefined ? ` ${slot + 1}` : ""}` : cardLabel(card));
  return onClick ? <button type="button" className={classes} onClick={onClick} aria-label={accessible} aria-pressed={eligible ? selected : undefined} data-slot={slot}>{content}</button> : <div className={classes} role="img" aria-label={accessible} data-slot={slot}>{content}</div>;
}
