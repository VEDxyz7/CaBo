"use client";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { SiteHeader } from "../layout/site-header";
import { SiteFooter } from "../layout/site-footer";
import { Icon } from "../ui/icon";
import { MultiplayerClient } from "./multiplayer-client";
import { PlayingCard } from "./playing-card";
import { useWalletSession, shortAddress } from "../layout/wallet-control";
interface Room { id: string; capacity: number; present: number }
export function LobbyClient() {
  const { connected } = useWalletSession();
  return connected ? <MultiplayerClient key={`${connected.info.uuid}:${connected.address}`} wallet={connected}/> : <PreviewLobbyClient/>;
}
function PreviewLobbyClient() {
  const router = useRouter();
  const { connected } = useWalletSession();
  const [tab, setTab] = useState<"create" | "join">("create");
  const [capacity, setCapacity] = useState(4);
  const [name, setName] = useState("Alex");
  const [joinId, setJoinId] = useState("");
  const [room, setRoom] = useState<Room | null>(null);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  function create(event: FormEvent) {
    event.preventDefault(); setError("");
    if (!name.trim()) { setError("Add a display name before taking a seat."); return; }
    if (tab === "join" && !/^(?:CABO-)?[0-9]{1,12}$/i.test(joinId.trim())) { setError("Use a numeric preview game ID, such as 2048 or CABO-2048."); return; }
    setRoom({ id: tab === "join" ? `CABO-${joinId.trim().replace(/^CABO-/i, "")}` : "CABO-2048", capacity, present: tab === "join" ? 2 : 1 });
  }
  async function copy() {
    try { await navigator.clipboard.writeText(room?.id ?? "CABO-2048"); setCopied(true); } catch { setError("Clipboard unavailable. Select and copy the room ID shown above."); }
  }
  function start() { if (!room || room.present < 2) return; setBusy(true); router.push(`/preview?scenario=${room.capacity === 2 ? "two" : room.capacity === 3 ? "three" : "setup"}`); }
  return <div className="page-shell"><a className="skip-link" href="#lobby-content">Skip to lobby</a><SiteHeader wallet/><main id="lobby-content" className="lobby-main"><div className="page-intro"><h1>Preview lobby</h1><p>Explore a prepared room. Guests and game states are simulated.</p></div><div className="lobby-layout"><section className="lobby-card" aria-label="Room controls"><div className="lobby-card-top"><span className="mode-pill">Local preview</span><span><Icon name="users"/>2–4 players</span></div>
    {!room ? <><div className="segmented" role="tablist" aria-label="Room action"><button role="tab" aria-selected={tab === "create"} onClick={() => { setTab("create"); setError(""); }}>Create a room</button><button role="tab" aria-selected={tab === "join"} onClick={() => { setTab("join"); setError(""); }}>Join a room</button></div><form onSubmit={create}><label className="field-label" htmlFor="display-name">Display name</label><input id="display-name" maxLength={24} value={name} onChange={event => setName(event.target.value)} autoComplete="nickname"/>{tab === "join" && <><label className="field-label" htmlFor="room-id">Preview game ID</label><input id="room-id" value={joinId} onChange={event => setJoinId(event.target.value)} placeholder="e.g. CABO-2048"/><small>Loads a local room example, not a room on the blockchain.</small></>}<fieldset className="capacity-field"><legend className="field-label">Seats at the table</legend><div className="capacity-buttons">{[2, 3, 4].map(count => <button type="button" aria-pressed={capacity === count} key={count} onClick={() => setCapacity(count)}><Icon name="users"/>{count} players</button>)}</div></fieldset><div className="room-setting"><Icon name="clock"/><div><strong>Standard table</strong><span>40s action · 15s snaps · 5s CABO</span></div><span className="setting-tag">Free play</span></div><button type="submit" className="button primary full-width">{tab === "create" ? "Create preview room" : "Join preview room"}</button></form></> : <div className="room-waiting"><div className="room-id-row"><div><span className="field-label">Preview room</span><h2>{room.id}</h2></div><button className="icon-button" onClick={() => void copy()} aria-label="Copy room ID"><Icon name={copied ? "check" : "copy"}/></button></div><p className="muted">{room.present < 2 ? "Add a guest to start." : "Your preview is ready."}</p><div className="lobby-seats">{Array.from({ length: room.capacity }, (_, seat) => <div className={`lobby-seat ${seat < room.present ? "occupied" : ""}`} key={seat}><span className={`avatar avatar-${seat}`}>{seat < room.present ? (seat === 0 ? name[0] : ["", "M", "T", "J"][seat]) : "+"}</span><div><strong>{seat === 0 ? `${name.trim()} (you)` : seat < room.present ? ["", "Maya", "Theo", "Jules"][seat] : "Open seat"}</strong><small>{seat === 0 ? connected ? shortAddress(connected.address) : "Preview identity · no wallet" : seat < room.present ? "Prepared guest · ready" : "Waiting for a player"}</small></div>{seat < room.present && <Icon name="check"/>}</div>)}</div><div className="room-buttons">{room.present < room.capacity && <button className="button secondary" onClick={() => setRoom({ ...room, present: room.present + 1 })}><Icon name="users"/>Add preview guest</button>}<button className="button primary" onClick={start} disabled={room.present < 2 || busy}>{busy ? "Opening the table…" : "Start preview game"}</button><button className="text-button" onClick={() => { setRoom(null); setBusy(false); setCopied(false); }}>Leave preview room</button></div><small>Start opens a prepared {room.capacity}-seat scenario. Added guests are simulated; no multiplayer connection is created.</small></div>}
    {error && <p role="alert" className="notice error-notice">{error}</p>}<div className="lobby-connection"><Icon name="wallet"/><span>{connected ? `${shortAddress(connected.address)} · Sepolia` : "No wallet needed for preview"}</span></div></section>
    <aside className="lobby-aside"><div className="lobby-card-fan" aria-hidden="true"><PlayingCard card={{ visibility: "hidden" }} size="large"/><PlayingCard card={{ visibility: "public", identity: { rank: "K", suit: "hearts" } }} size="large"/><PlayingCard card={{ visibility: "hidden" }} size="large"/></div><h2>Every card counts</h2><p>Red Kings score −2. An empty hand scores zero. The lowest final total wins.</p><Link href="/how-to-play" className="text-link">How to play</Link><div className="integration-note"><Icon name="info"/><div><strong>Connect for live multiplayer</strong><p>Connect a Sepolia wallet to create or join a live table using valueless mock cUSDT. Sepolia test ETH pays gas; local practice stays free.</p><Link href="/live">Open live Sepolia</Link></div></div></aside></div></main><SiteFooter/></div>;
}
