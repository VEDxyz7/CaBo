import type { CardIdentity, Phase, ResultView } from "../types";

export type Difficulty = "easy" | "medium" | "hard";
export type TimerMode = "casual" | "standard";
export interface PracticeConfig { bots: 1 | 2 | 3; difficulty: Difficulty; timers: TimerMode; name: string }
export interface CardInstance { id: string; identity: CardIdentity }
export interface Target { seat: number; slot: number; instanceId: string }
export interface Memory { identity: CardIdentity; seenTurn: number }
export interface PracticePlayer {
  seat: number; name: string; bot: boolean; ready: boolean; turns: number;
  slots: (CardInstance | null)[];
  /** Engine-only memory. A policy receives only its own filtered observations. */
  knowledge: Record<string, Memory>;
}
export type PracticePhase = Extract<Phase, "INITIAL_PEEK" | "AWAITING_DRAW" | "AWAITING_DECISION" | "CARD_POWER" | "NORMAL_SNAP" | "AWAITING_SNAP_TRANSFER" | "CABO_DECISION" | "FINAL_SNAP" | "FINAL_REVEAL" | "FINISHED">;
export interface PowerState { rank: string; stage: "select" | "peek" | "queen"; targets: Target[] }
export interface PracticeEvent { id: number; text: string; kind: "turn" | "draw" | "discard" | "power" | "swap" | "correct" | "incorrect" | "transfer" | "cabo" | "reveal" | "info"; seats: number[]; instances: string[] }
export interface PracticeState {
  mode: "practice"; id: string; config: PracticeConfig; revision: number; nextCard: number;
  players: PracticePlayer[]; activeSeat: number; starter: number; turn: number;
  phase: PracticePhase; phaseStartedAt: number; deadline: number | null; actionDeadline: number | null;
  drawn: CardInstance | null; discards: CardInstance[]; discardVersion: number;
  power: PowerState | null;
  transfer: { snapper: number; destination: Target; resume: "NORMAL_SNAP" | "FINAL_SNAP"; remainingMs: number } | null;
  caboCaller: number | null; finalQueue: number[];
  windowId: number; revealed: number; results: ResultView[] | null; events: PracticeEvent[];
}
export type PracticeAction =
  | { type: "ready" } | { type: "draw" } | { type: "discard" }
  | { type: "replace"; target: Target }
  | { type: "power"; targets: Target[] }
  | { type: "finish-power"; swap?: boolean }
  | { type: "snap"; target: Target; version: number }
  | { type: "transfer"; target: Target }
  | { type: "call-cabo" } | { type: "continue" } | { type: "pass-snaps" };
/** Returns an unbiased integer in [0, limit). Injectable for reproducible tests. */
export type RandomInt = (limit: number) => number;

export interface ObservedSlot { seat: number; slot: number; instanceId: string; known?: CardIdentity }
/** This is the ENTIRE input to bot policies. No engine state or other memories. */
export interface BotObservation {
  seat: number; difficulty: Difficulty; phase: PracticePhase; activeSeat: number; ready: boolean;
  slots: ObservedSlot[]; drawn: CardIdentity | null; discard: CardIdentity | null; version: number;
  power: PowerState | null; transferSnapper: number | null; caboCaller: number | null;
  turn: number; turnsTaken: number; playerCount: number;
}
