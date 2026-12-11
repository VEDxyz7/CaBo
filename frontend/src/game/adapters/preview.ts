import type { CardIdentity, CardView, GameView, Lifecycle, Phase, PreviewAction, ResultView, Scenario } from "../types";

/** Finite storyboard, not a game engine. No dealing, random numbers, rank comparisons,
 * scoring, penalty allocation or live transition validation happens here.
 * Fixture plaintext is inspectable in the bundle: preview has NO cryptographic security.
 * Only projectFrame's viewer-filtered output reaches player-facing React state. */
interface FixtureSlot { instanceId: string; occupied: boolean; fresh?: boolean }
interface Frame {
  phase: Phase; title: string; instruction: string; status?: Lifecycle;
  remaining?: number; duration?: number; paused?: boolean; activeSeat?: number;
  actions: PreviewAction[]; activity?: string[]; discard?: CardIdentity | null;
  version?: number; hands?: FixtureSlot[][];
  views?: Record<number, Record<string, CardIdentity>>;
  publicCards?: Record<string, CardIdentity>;
  drawn?: { identity: CardIdentity; viewer: number };
  caboCaller?: number; finalTurns?: number;
  revealProgress?: { verified: number; total: number }; results?: ResultView[];
  outcome?: GameView["outcome"];
}
const card = (rank: string, suit: CardIdentity["suit"]): CardIdentity => ({ rank, suit });
const FIVE = card("5", "clubs");
const DRAW = card("3", "hearts");
const names = ["Alex", "Maya", "Theo", "Jules"];
const wallets = ["0x71A0…c421", "0x8bF2…a903", "0x3E18…d802", "0x92C4…b710"];
const identities: CardIdentity[][] = [
  [card("Q", "spades"), card("4", "diamonds"), card("5", "hearts"), card("K", "diamonds")],
  [card("5", "clubs"), card("9", "hearts"), card("8", "spades"), card("2", "clubs")],
  [card("9", "clubs"), card("J", "hearts"), card("A", "clubs"), card("K", "spades")],
  [card("Q", "hearts"), card("2", "diamonds"), card("7", "clubs"), card("6", "spades")],
];
const hand = (seat: number): FixtureSlot[] => [0, 1, 2, 3].map(slot => ({ instanceId: `p${seat}-${slot}`, occupied: true }));
const baseHands = (): FixtureSlot[][] => [0, 1, 2, 3].map(hand);
const empty: CardView = { visibility: "hidden" };
const action = (id: string, label: string, next: string, extra: Partial<PreviewAction> = {}): PreviewAction => ({ id, label, next, ...extra });
const selected = (id: string, label: string, next: string, keys: string[][], actor = 0): PreviewAction => action(id, label, next, { targets: keys, actor });
const clocks: Partial<Record<Phase, number>> = { INITIAL_PEEK: 15, AWAITING_DRAW: 40, AWAITING_DECISION: 40, CARD_POWER: 40, NORMAL_SNAP: 15, CABO_DECISION: 5, AWAITING_SNAP_TRANSFER: 10, FINAL_SNAP: 60 };

export const SCENARIOS: readonly Scenario[] = [
  { id: "two", label: "Two at the table", group: "A complete walkthrough", description: "A guided round, from the first draw to the final reveal.", players: 2 },
  { id: "three", label: "Three-player table", group: "A complete walkthrough", description: "The same guided round with three seats.", players: 3 },
  { id: "four", label: "Four-player table", group: "A complete walkthrough", description: "A full table, with every player in view.", players: 4 },
  { id: "setup", label: "Dealing & initial peek", group: "Learn the moves", description: "Encrypted dealing, starter selection and bottom-two peeks.", players: 4 },
  { id: "draw", label: "Draw & replace", group: "Learn the moves", description: "Privately view the draw and replace the highlighted slot.", players: 4 },
  ...[7, 8, 9, 10, 11, 12].map(value => ({ id: `power-${value}`, label: `${value === 11 ? "Jack" : value === 12 ? "Queen" : value} · ${value <= 8 ? "Peek your card" : value <= 10 ? "Peek an opponent" : value === 11 ? "Blind swap" : "Peek & choose"}`, group: "Card powers", description: "Select the highlighted example cards; the outcome is pre-authored.", players: 4 })),
  { id: "snap-own", label: "Correct own snap", group: "Snaps & transfers", description: "Throw the highlighted five into the discard.", players: 4 },
  { id: "snap-own-wrong", label: "Incorrect own snap", group: "Snaps & transfers", description: "An accepted wrong throw and two unseen penalties.", players: 4 },
  { id: "snap-opponent", label: "Correct opponent snap", group: "Snaps & transfers", description: "Validate the throw, then choose a transfer source.", players: 4 },
  { id: "snap-opponent-wrong", label: "Incorrect opponent snap", group: "Snaps & transfers", description: "Opponent hole stays empty; no transfer follows.", players: 4 },
  { id: "transfer", label: "Choose a transfer", group: "Snaps & transfers", description: "A separate ten-second choice after validation.", players: 4 },
  { id: "expanded", label: "Expanded hands & holes", group: "Table states", description: "Stable positions, empty slots and an eight-slot hand.", players: 4 },
  { id: "pending", label: "Transaction lifecycle", group: "Table states", description: "Wallet, submission and confirmation presentation.", players: 4 },
  { id: "decryption", label: "Decryption & recovery", group: "Table states", description: "Private, public and recovery states. Nothing is actually decrypted.", players: 4 },
  { id: "stale", label: "Stale request & retry", group: "Table states", description: "A rejected version does not add penalties.", players: 4 },
  { id: "timeout", label: "Transfer timeout", group: "Table states", description: "Elapsed time still needs a transaction and a verified selector proof.", players: 4 },
  { id: "cabo", label: "CABO & final round", group: "The endgame", description: "The caller sits out while other players finish.", players: 4 },
  { id: "reveal", label: "Partial final reveal", group: "The endgame", description: "Retain verified cards while waiting on the remaining chunk.", players: 4 },
  { id: "ties", label: "Shared winners", group: "The endgame", description: "Negative scores, an empty hand, and competition rankings.", players: 4 },
];

const replacedHands = baseHands();
replacedHands[0][0] = { instanceId: "draw-1", occupied: true, fresh: true };
const ownSnapHands = baseHands();
ownSnapHands[0][2] = { ...ownSnapHands[0][2], occupied: false };
const opponentSnapHands = baseHands();
opponentSnapHands[1][0] = { ...opponentSnapHands[1][0], occupied: false };
const transferHands = opponentSnapHands.map(slots => slots.map(slot => ({ ...slot })));
transferHands[0][0] = { instanceId: "p0-0", occupied: false };
transferHands[1][0] = { instanceId: "p0-0", occupied: true, fresh: true };
const ownPenaltyHands = baseHands();
ownPenaltyHands[0][1] = { instanceId: "penalty-a", occupied: true, fresh: true };
ownPenaltyHands[0].push({ instanceId: "penalty-b", occupied: true, fresh: true });
const opponentPenaltyHands = opponentSnapHands.map(slots => slots.map(slot => ({ ...slot })));
// This example targets Maya's nine, not her five.
opponentPenaltyHands[1][0] = { instanceId: "p1-0", occupied: true };
opponentPenaltyHands[1][1] = { instanceId: "p1-1", occupied: false };
opponentPenaltyHands[0].push({ instanceId: "penalty-c", occupied: true, fresh: true }, { instanceId: "penalty-d", occupied: true, fresh: true });
const swappedHands = baseHands();
swappedHands[0][0] = { instanceId: "p1-1", occupied: true, fresh: true };
swappedHands[1][1] = { instanceId: "p0-0", occupied: true, fresh: true };
const expandedHands = baseHands();
expandedHands[0] = [hand(0)[0], { instanceId: "hole-1", occupied: false }, hand(0)[2], hand(0)[3], { instanceId: "extra-1", occupied: true }, { instanceId: "hole-5", occupied: false }, { instanceId: "extra-2", occupied: true }, { instanceId: "extra-3", occupied: true }];
expandedHands[2][1] = { instanceId: "p2-1", occupied: false };

const finalHands: FixtureSlot[][] = [
  [{ instanceId: "end-a", occupied: true }, { instanceId: "end-b", occupied: true }, { instanceId: "end-c", occupied: true }, { instanceId: "end-hole", occupied: false }],
  [{ instanceId: "end-d", occupied: true }, { instanceId: "end-e", occupied: true }, { instanceId: "end-f", occupied: true }, { instanceId: "end-hole-2", occupied: false }],
  [0, 1, 2, 3].map(slot => ({ instanceId: `empty-${slot}`, occupied: false })),
  [{ instanceId: "end-g", occupied: true }, { instanceId: "end-h", occupied: true }, { instanceId: "end-i", occupied: true }, { instanceId: "end-j", occupied: true }],
];
const finalIdentities = { "end-a": card("K", "hearts"), "end-b": card("K", "diamonds"), "end-c": card("3", "clubs"), "end-d": card("K", "hearts"), "end-e": card("K", "diamonds"), "end-f": card("3", "diamonds"), "end-g": card("2", "spades"), "end-h": card("A", "hearts"), "end-i": card("A", "spades"), "end-j": card("A", "clubs") };
const allResults: ResultView[] = [{ seat: 0, score: -1, rank: 1, winner: true }, { seat: 1, score: -1, rank: 1, winner: true }, { seat: 2, score: 0, rank: 3, winner: false }, { seat: 3, score: 5, rank: 4, winner: false }];
const endActions = [action("again", "Explore another scenario", "$explore"), action("lobby", "Return to lobby", "$lobby", { style: "secondary" })];

function frames(count: number): Record<string, Frame> {
  const previewResults = count === 2 ? allResults.slice(0, 2) : allResults.slice(0, count);
  return {
    deal: { phase: "DEALING", title: "A fresh start. All yours to discover.", instruction: "Four encrypted cards per seat. No card values are exposed during dealing.", status: "computing", paused: true, discard: null, actions: [action("deal", "Show prepared deal", "starter")], activity: ["Prepared example: encrypted dealing requested."] },
    starter: { phase: "STARTER_PENDING", title: "Let chance choose.", instruction: "In live play the starter requires a verified on-chain random result. This example has Alex starting.", status: "disclosure", paused: true, discard: null, actions: [action("starter", "View starter example", "peek")] },
    peek: { phase: "INITIAL_PEEK", title: "Remember these two.", instruction: "Only your bottom two cards are visible. Take a look, then mark yourself ready.", discard: null, actions: [action("ready", "I'm ready", "ready", { actor: 0 })], views: Object.fromEntries([0, 1, 2, 3].map(seat => [seat, { [`p${seat}-2`]: identities[seat][2], [`p${seat}-3`]: identities[seat][3] }])) },
    ready: { phase: "INITIAL_PEEK", title: "Cards down. Memory on.", instruction: "You're ready. In this prepared room the other players are ready too.", discard: null, actions: [action("begin", "Begin the round", "draw")] },
    draw: { phase: "AWAITING_DRAW", title: "A good memory starts here.", instruction: "Alex is up. Draw one card, then decide whether it belongs in your hand.", discard: null, actions: [action("draw", "Draw a card", "draw-private", { actor: 0 })] },
    "draw-private": { phase: "AWAITING_DECISION", title: "Your next move is private.", instruction: "Waiting for a private view of the drawn card. In preview, continue to the prepared result.", status: "private-decryption", paused: true, drawn: { identity: DRAW, viewer: -1 }, actions: [action("decrypt", "Show prepared private view", "decision", { actor: 0 })] },
    decision: { phase: "AWAITING_DECISION", title: "A three. Keep it close?", instruction: "Discard the draw, or select your highlighted top-left slot to preview a replacement.", remaining: 32, drawn: { identity: DRAW, viewer: 0 }, actions: [action("discard", "Discard the draw", "discard-wait", { actor: 0 }), selected("replace", "Replace selected card", "replace-wait", [["0:0"]])], views: { 0: {} } },
    "discard-wait": { phase: "PENDING_DISCLOSURE", title: "Making it public.", instruction: "The discard becomes authoritative only after its decryption proof verifies.", status: "disclosure", paused: true, actions: [action("published", "Show prepared disclosure", "discarded")] },
    discarded: { phase: "NORMAL_SNAP", title: "Three is the new target.", instruction: "The scripted discard is public. A real snap must reference its current discard version.", discard: DRAW, version: 8, actions: [action("close", "Preview window closing", "cabo-decision")], activity: ["Alex discarded 3 of hearts. Target version 8."] },
    "replace-wait": { phase: "PENDING_DISCLOSURE", title: "Trading one unknown for another.", instruction: "The displaced card awaits verified public disclosure. Your incoming draw stays private.", status: "disclosure", paused: true, actions: [action("replaced", "Show prepared replacement", "replaced")] },
    replaced: { phase: "NORMAL_SNAP", title: "Same slot. A different possibility.", instruction: "The three occupies slot 1; the displaced Queen is public. It activates no power.", discard: identities[0][0], version: 8, hands: replacedHands, views: { 0: { "draw-1": DRAW } }, actions: [action("close", "Preview window closing", "cabo-decision")], activity: ["Alex replaced slot 1. Queen of spades discarded; no power."] },
    "snap-own": { phase: "NORMAL_SNAP", title: "Know a five? Make your move.", instruction: "Select Alex's highlighted bottom-left card. This prepared example is a correct own snap.", actions: [selected("snap", "Submit selected snap", "validate-own", [["0:2"]])] },
    "snap-own-wrong": { phase: "NORMAL_SNAP", title: "Even a wrong throw stays public.", instruction: "Select Alex's highlighted top-right card to explore an incorrect own snap.", actions: [selected("snap", "Submit selected snap", "validate-wrong-own", [["0:1"]])] },
    "snap-opponent": { phase: "NORMAL_SNAP", title: "A little attention goes a long way.", instruction: "Select Maya's highlighted top-left card. No transfer source is chosen until validation.", actions: [selected("snap", "Submit selected snap", "validate-opponent", [["1:0"]])] },
    "snap-opponent-wrong": { phase: "NORMAL_SNAP", title: "A risk, and a consequence.", instruction: "Select Maya's highlighted top-right card to explore an incorrect opponent snap.", actions: [selected("snap", "Submit selected snap", "validate-wrong-opponent", [["1:1"]])] },
    "validate-own": { phase: "SNAP_VALIDATION", title: "One snap at a time.", instruction: "Other snaps are blocked while the encrypted comparison and public throw await verification.", status: "validation", paused: true, remaining: 9, actions: [action("resolve", "Show prepared correct result", "own-correct")] },
    "validate-opponent": { phase: "SNAP_VALIDATION", title: "The source comes later.", instruction: "The target is reserved. The prepared result will open the transfer selection only after validation.", status: "validation", paused: true, remaining: 9, actions: [action("resolve", "Show prepared correct result", "transfer")] },
    "validate-wrong-own": { phase: "SNAP_VALIDATION", title: "Checking the throw.", instruction: "The browser does not compare ranks. The next frame is a pre-authored incorrect result.", status: "validation", paused: true, actions: [action("resolve", "Show prepared incorrect result", "wrong-own")] },
    "validate-wrong-opponent": { phase: "SNAP_VALIDATION", title: "Checking the throw.", instruction: "This example has an incorrect result. No opponent-card transfer will follow.", status: "validation", paused: true, actions: [action("resolve", "Show prepared incorrect result", "wrong-opponent")] },
    "own-correct": { phase: "NORMAL_SNAP", title: "One less card to remember.", instruction: "Correct own snap. Slot 3 stays empty; the remaining cards keep their positions.", hands: ownSnapHands, discard: identities[0][2], version: 8, remaining: 9, outcome: "correct", actions: [action("close", "Preview window closing", "cabo-decision")], activity: ["Correct own snap. Alex's slot 3 is now empty."] },
    "wrong-own": { phase: "NORMAL_SNAP", title: "Two new unknowns.", instruction: "Incorrect snap. The four is public; two unseen penalties refill the thrown-card hole, then append one slot.", hands: ownPenaltyHands, discard: identities[0][1], version: 8, remaining: 9, outcome: "incorrect", actions: [action("close", "Preview window closing", "cabo-decision")], activity: ["Incorrect own snap. Two hidden penalty cards assigned."] },
    "wrong-opponent": { phase: "NORMAL_SNAP", title: "Their hole. Your two unknowns.", instruction: "Maya's nine becomes the target. Her slot stays empty; Alex receives two unseen penalties. No transfer.", hands: opponentPenaltyHands, discard: identities[1][1], version: 8, remaining: 9, outcome: "incorrect", actions: [action("close", "Preview window closing", "cabo-decision")], activity: ["Incorrect opponent snap. Opponent slot 2 remains empty.", "Two hidden penalties assigned to Alex; no transfer."] },
    transfer: { phase: "AWAITING_SNAP_TRANSFER", title: "A correct read. Now pass a card.", instruction: "Choose Alex's highlighted top-left card for Maya's reserved hole. It moves face down, with no new viewing permission.", hands: opponentSnapHands, discard: FIVE, version: 8, outcome: "correct", actions: [selected("transfer", "Transfer selected card", "transferred", [["0:0"]]), action("timeout", "Preview random timeout transfer", "transferred", { style: "secondary" })] },
    transferred: { phase: "NORMAL_SNAP", title: "The table shifts. The clock resumes.", instruction: "The scripted transfer fills Maya's slot 1 and empties Alex's slot 1. Nine saved snap seconds resume.", hands: transferHands, discard: FIVE, version: 8, remaining: 9, actions: [action("close", "Preview window closing", "cabo-decision")], activity: ["Face-down transfer completed. No recipient decryption access added.", "Saved snap window resumed: 9 seconds."] },
    expanded: { phase: "NORMAL_SNAP", title: "Every space tells a story.", instruction: "Hands can grow. Holes retain their positions, and occupied slots never compact. Scroll the expanded hand to inspect every slot.", hands: expandedHands, actions: [action("next", "Explore a snap", "$scenario:snap-own")] },
    "cabo-decision": { phase: "CABO_DECISION", title: "Trust your memory. Make the call.", instruction: "Normal snaps are complete. Only Alex, the active player, can call CABO in this five-second stage.", actions: [action("cabo", "Call CABO", "cabo-called", { actor: 0, style: "primary" }), action("continue", "Continue", "next-turn", { actor: 0, style: "secondary" })] },
    "next-turn": { phase: "AWAITING_DRAW", title: "Over to Maya.", instruction: "This prepared example advances to the next player. Switch perspective to inspect their view.", activeSeat: 1, actions: [action("endgame", "Explore the CABO ending", "cabo-decision")] },
    "cabo-called": { phase: "AWAITING_DRAW", title: "CABO.", instruction: "Alex takes no further turns, but may still snap. Every other player gets exactly one final turn.", activeSeat: 1, caboCaller: 0, finalTurns: count - 1, outcome: "cabo", actions: [action("final-turns", "Show prepared final turns", "last-turn")], activity: ["Alex called CABO. Final round begins."] },
    "last-turn": { phase: "AWAITING_DRAW", title: "One final turn remains.", instruction: "This snapshot skips ahead in the authored walkthrough. It does not simulate the other players' actions.", activeSeat: count - 1, caboCaller: 0, finalTurns: 1, actions: [action("final-snap", "Open final snap example", "final-snap")] },
    "final-snap": { phase: "FINAL_SNAP", title: "Sixty seconds. One last chance.", instruction: "Every player, including the CABO caller, may snap. Try Maya's highlighted five, or preview the window closing.", discard: FIVE, caboCaller: 0, finalTurns: 0, actions: [selected("snap", "Submit final snap", "validate-final", [["1:0"]]), action("reveal", "Preview final window closing", "reveal", { style: "secondary" })] },
    "validate-final": { phase: "SNAP_VALIDATION", title: "One final encrypted comparison.", instruction: "This prepared opponent snap resolves inside the separate final snap window.", status: "validation", paused: true, remaining: 32, caboCaller: 0, actions: [action("resolve", "Show prepared final snap result", "final-transfer")] },
    "final-transfer": { phase: "AWAITING_SNAP_TRANSFER", title: "A final card to pass.", instruction: "Choose Alex's highlighted top-left source. The final snap clock is paused with 32 seconds saved.", hands: opponentSnapHands, discard: FIVE, version: 8, caboCaller: 0, actions: [selected("transfer", "Transfer selected card", "final-transferred", [["0:0"]]), action("timeout", "Preview random timeout transfer", "final-transferred", { style: "secondary" })] },
    "final-transferred": { phase: "FINAL_SNAP", title: "Thirty-two seconds, just as before.", instruction: "The face-down transfer is complete. The saved final window resumes, rather than starting a new minute.", hands: transferHands, discard: FIVE, version: 8, remaining: 32, caboCaller: 0, actions: [action("reveal", "Preview final window closing", "reveal")] },
    reveal: { phase: "FINAL_REVEAL", title: "The unknown becomes the story.", instruction: "The final snapshot is frozen. Results appear only after every required reveal verifies.", status: "final-reveal", paused: true, hands: finalHands, caboCaller: 0, revealProgress: { verified: 0, total: count === 4 ? 2 : 1 }, actions: [action("chunk", count === 4 ? "Show prepared first chunk" : "Show prepared reveal", count === 4 ? "partial" : "results")] },
    partial: { phase: "FINAL_REVEAL", title: "Some answers are worth waiting for.", instruction: "Verified cards stay visible. The remaining chunk can be retried without changing those results.", status: "final-reveal", paused: true, hands: finalHands, publicCards: { "end-a": finalIdentities["end-a"], "end-b": finalIdentities["end-b"], "end-c": finalIdentities["end-c"], "end-d": finalIdentities["end-d"] }, caboCaller: 0, revealProgress: { verified: 1, total: 2 }, actions: [action("finish", "Show prepared remaining reveal", "results")] },
    results: { phase: "FINISHED", title: "A little less is everything.", instruction: "Prepared final results. Equal totals share ranks and victory; the CABO caller has no advantage.", hands: finalHands, publicCards: finalIdentities, results: previewResults, actions: endActions, caboCaller: 0, revealProgress: { verified: count === 4 ? 2 : 1, total: count === 4 ? 2 : 1 }, activity: ["All prepared reveals complete. Results are a fixture, not browser-calculated scores."] },
    wallet: { phase: "AWAITING_DRAW", title: "A moment for your wallet.", instruction: "Simulated wallet confirmation. No real wallet request or transaction is sent by preview.", status: "wallet", paused: true, actions: [action("sign", "Preview approval", "submitted"), action("reject", "Preview rejection", "rejected", { style: "secondary" })] },
    submitted: { phase: "AWAITING_DRAW", title: "Your move is on its way.", instruction: "Simulated submission. No transaction hash is fabricated.", status: "submitted", paused: true, actions: [action("confirm", "Preview confirmation", "confirmed")] },
    confirmed: { phase: "PENDING_DISCLOSURE", title: "Confirmed. Now the encrypted work.", instruction: "In live play a confirmed transaction can still require computation and decryption.", status: "confirmed", paused: true, actions: [action("compute", "Preview computation", "compute")] },
    compute: { phase: "PENDING_DISCLOSURE", title: "Working without looking.", instruction: "Encrypted computation pending. This is presentation only; no FHE operation is running.", status: "computing", paused: true, actions: [action("private", "Preview private decryption", "draw-private")] },
    rejected: { phase: "AWAITING_DRAW", title: "No move was made.", instruction: "The simulated wallet request was rejected. Your hand and turn state are unchanged.", status: "rejected", paused: true, actions: [action("retry", "Try the example again", "wallet")] },
    recovery: { phase: "PENDING_DISCLOSURE", title: "A pause that needs attention.", instruction: "Live recovery is blocked by known backend confidentiality findings. Preview never cancels a real disclosure.", status: "recovery", paused: true, actions: [action("retry", "Retry prepared disclosure", "discard-wait")] },
    stale: { phase: "NORMAL_SNAP", title: "The target moved first.", instruction: "A newer discard version made this request stale. No card was removed and no penalty was assigned.", status: "rejected", paused: true, actions: [action("refresh", "Load refreshed preview", "snap-own")] },
    timeout: { phase: "AWAITING_SNAP_TRANSFER", title: "The choice window has closed.", instruction: "Time alone does not move a card. In live play, any account may submit the random selector proof after the deadline.", status: "timeout", remaining: 0, hands: opponentSnapHands, discard: FIVE, version: 8, actions: [action("timeout", "Show prepared timeout transfer", "transferred")] },
  };
}

function powerFrame(value: number): Frame {
  const rank = value === 11 ? "J" : value === 12 ? "Q" : String(value);
  const own = value <= 8;
  const pair = value >= 11;
  return { phase: "CARD_POWER", title: own ? "A second look, just for you." : value <= 10 ? "A glimpse across the table." : value === 11 ? "A swap. No peeking." : "Look first. Then trust yourself.", instruction: own ? "Select Alex's highlighted top-left card for a private peek." : value <= 10 ? "Select Maya's highlighted top-right card. Only Alex gets to see it." : "Select Alex's top-left card and Maya's top-right card. They belong to different players.", discard: card(rank, "diamonds"), remaining: 26, actions: [selected("power", pair ? value === 11 ? "Confirm blind swap" : "Peek at selected pair" : "Peek at selected card", `power-result-${value}`, pair ? [["0:0"], ["1:1"]] : [[own ? "0:0" : "1:1"]]), action("skip", "Skip power", "power-skipped", { actor: 0, style: "secondary" })] };
}
function powerResult(value: number): Frame {
  const pair = value === 12;
  return { phase: pair ? "CARD_POWER" : "NORMAL_SNAP", title: value === 11 ? "The cards moved. Their secrets didn't." : "For your eyes only.", instruction: value === 11 ? "The example swapped two cards without revealing either or granting new viewing permission." : pair ? "Alex can see the selected pair. Swap that exact pair, or keep both where they are." : "The selected identity is private to Alex. Switch to another perspective to verify it stays hidden.", remaining: pair ? 20 : 15, hands: value === 11 ? swappedHands : undefined, views: value === 11 ? undefined : { 0: value <= 8 ? { "p0-0": identities[0][0] } : pair ? { "p0-0": identities[0][0], "p1-1": identities[1][1] } : { "p1-1": identities[1][1] } }, actions: pair ? [action("swap", "Swap this pair", "queen-swapped", { actor: 0 }), action("keep", "Keep their positions", "power-skipped", { actor: 0, style: "secondary" })] : [action("close", "Preview window closing", "cabo-decision")], activity: [value === 11 ? "Blind swap completed. No new viewing access." : "Private view authorized to Alex only."] };
}
function allFrames(count: number) {
  const result = frames(count);
  for (const value of [7, 8, 9, 10, 11, 12]) { result[`power-${value}`] = powerFrame(value); result[`power-result-${value}`] = powerResult(value); }
  result["power-skipped"] = { phase: "NORMAL_SNAP", title: "Sometimes, knowing enough is enough.", instruction: "The power is complete. Cards return face down and the normal snap window begins.", actions: [action("close", "Preview window closing", "cabo-decision")] };
  result["queen-swapped"] = { phase: "NORMAL_SNAP", title: "A little knowledge changes the table.", instruction: "Only the peeked pair moved. Existing knowledge persists; the recipient gets no new viewing permission.", hands: swappedHands, actions: [action("close", "Preview window closing", "cabo-decision")] };
  return result;
}
const starts: Record<string, string> = { two: "draw", three: "draw", four: "draw", setup: "deal", draw: "decision", transfer: "transfer", expanded: "expanded", pending: "wallet", decryption: "recovery", stale: "stale", cabo: "cabo-decision", reveal: "reveal", ties: "results" };
export function getScenario(id: string): Scenario { return SCENARIOS.find(scenario => scenario.id === id) ?? SCENARIOS[0]; }
export function initialFrame(id: string): string { const scenario = getScenario(id); return starts[scenario.id] ?? scenario.id; }
export function projectFrame(scenarioId: string, frameId: string, viewer: number, history: readonly string[] = []): GameView {
  const scenario = getScenario(scenarioId);
  const story = allFrames(scenario.players);
  const frame = story[frameId] ?? story[initialFrame(scenario.id)];
  const safeViewer = viewer >= 0 && viewer < scenario.players ? viewer : 0;
  // Retain public topology between authored frames, without executing any card operation.
  const inheritedHands = [...history].reverse().map(id => story[id]?.hands).find(Boolean);
  const hands = frame.hands ?? inheritedHands ?? baseHands();
  const context = [...history.map(id => story[id]).filter(Boolean), frame].reverse();
  const discard = context.find(item => item.discard !== undefined)?.discard;
  const version = context.find(item => item.version !== undefined)?.version ?? (discard === null ? 0 : 7);
  const players = hands.slice(0, scenario.players).map((slots, seat) => ({ seat, name: names[seat], wallet: wallets[seat], ready: frameId === "ready" || seat !== 0, slots: slots.map((slot, index) => {
    const publicIdentity = frame.publicCards?.[slot.instanceId];
    const privateIdentity = frame.views?.[safeViewer]?.[slot.instanceId];
    const cardView: CardView = publicIdentity ? { visibility: "public", identity: publicIdentity } : privateIdentity ? { visibility: "private", identity: privateIdentity } : empty;
    return { slot: index, ...slot, card: slot.occupied ? cardView : empty };
  }) }));
  const duration = frame.duration ?? clocks[frame.phase] ?? 40;
  return { mode: "preview", gameId: "CABO-2048", phase: frame.phase, title: frame.title, instruction: frame.instruction, players, viewer: safeViewer, activeSeat: frame.activeSeat ?? 0, duration, remaining: frame.remaining ?? duration, paused: frame.paused ?? false, status: frame.status ?? "idle", discard: discard === undefined ? FIVE : discard, discardVersion: version, drawn: frame.drawn ? frame.drawn.viewer === safeViewer ? { visibility: "private", identity: frame.drawn.identity } : empty : null, actions: frame.actions, activity: frame.activity ?? ["Preview room opened. No blockchain transaction sent.", "All card identities and outcomes are prepared examples."], caboCaller: frame.caboCaller, finalTurns: frame.finalTurns, revealProgress: frame.revealProgress, results: frame.results, outcome: frame.outcome };
}
