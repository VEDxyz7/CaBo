export const PHASES = ["LOBBY", "DEALING", "STARTER_PENDING", "INITIAL_PEEK", "AWAITING_DRAW", "AWAITING_DECISION", "PENDING_DISCLOSURE", "CARD_POWER", "NORMAL_SNAP", "SNAP_VALIDATION", "AWAITING_SNAP_TRANSFER", "CABO_DECISION", "FINAL_SNAP", "FINAL_REVEAL", "FINISHED", "ABANDONED"] as const;
export type Phase = (typeof PHASES)[number];
export type Suit = "spades" | "clubs" | "hearts" | "diamonds";
export interface CardIdentity { rank: string; suit: Suit }
export type CardView = { visibility: "hidden" } | { visibility: "private" | "public"; identity: CardIdentity };
export interface SlotView { slot: number; instanceId: string; occupied: boolean; card: CardView; fresh?: boolean }
export interface PlayerView { seat: number; name: string; wallet: string; ready: boolean; slots: SlotView[] }
export type Lifecycle = "sync-error" | "synchronized" | "idle" | "wallet" | "submitted" | "confirmed" | "computing" | "private-decryption" | "disclosure" | "validation" | "final-reveal" | "timeout" | "rejected" | "recovery";
export type Selection = { seat: number; slot: number; instanceId: string };
export interface PreviewAction {
  id: string;
  label: string;
  next: string;
  style?: "primary" | "secondary" | "danger";
  /** Scripted target groups. These are presentation hints, never contract authorization. */
  targets?: readonly (readonly string[])[];
  actor?: number;
}
export interface ResultView { seat: number; score: number; rank: number; winner: boolean }
export interface GameView {
  mode: "preview" | "practice" | "live";
  gameId: string;
  preset?: number;
  maxPlayers?: number;
  creator?: string;
  blockNumber?: number;
  blockTimestamp?: number;
  deadline?: bigint;
  recoveryDeadline?: bigint;
  pendingResolution?: { kind: number; requestId: bigint };
  transactionProgress?: import("./adapters/live").AutoResolveProgress;
  spectator?: boolean;
  phase: Phase;
  title: string;
  instruction: string;
  players: PlayerView[];
  viewer: number;
  activeSeat: number;
  duration: number;
  remaining: number;
  paused: boolean;
  status: Lifecycle;
  discard: CardIdentity | null;
  discardVersion: number;
  drawn: CardView | null;
  actions: PreviewAction[];
  activity: string[];
  caboCaller?: number;
  finalTurns?: number;
  revealProgress?: { verified: number; total: number };
  results?: ResultView[];
  outcome?: "correct" | "incorrect" | "cabo";
}
export interface Scenario { id: string; label: string; group: string; description: string; players: number }
export const STANDARD_CLOCKS = { INITIAL_PEEK: 15, AWAITING_DRAW: 40, AWAITING_DECISION: 40, CARD_POWER: 40, NORMAL_SNAP: 15, CABO_DECISION: 5, AWAITING_SNAP_TRANSFER: 10, FINAL_SNAP: 60 } as const;
/** Order matches getDurations: peek, action/power, snaps, CABO, transfer, final snaps. */
export const PRESET_CLOCKS = {
  0: [15, 40, 15, 5, 10, 60],
  1: [30, 60, 25, 10, 15, 60],
  2: [30, 90, 45, 30, 30, 90],
} as const;
export const PHASE_LABELS: Record<Phase, string> = {
  LOBBY: "In the lobby", DEALING: "Encrypted dealing", STARTER_PENDING: "Choosing the starter", INITIAL_PEEK: "Your first look", AWAITING_DRAW: "Draw a card", AWAITING_DECISION: "Keep it or leave it", PENDING_DISCLOSURE: "Public disclosure", CARD_POWER: "A little advantage", NORMAL_SNAP: "The snap window", SNAP_VALIDATION: "Validating the snap", AWAITING_SNAP_TRANSFER: "Pass a card", CABO_DECISION: "Your call", FINAL_SNAP: "One last chance", FINAL_REVEAL: "The reveal", FINISHED: "Cards on the table", ABANDONED: "Game closed",
};
