import { render, screen, cleanup } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { ConfirmedGame, Handle } from "@/lib/web3/contracts";
import { initialPeekHandles, liveDuration, liveSecondsRemaining, projectLiveGame } from "@/game/adapters/live-view";
import { GameTable } from "@/components/game/game-table";
import { Results } from "@/components/game/results";
import { PRESET_CLOCKS, type Phase } from "@/game/types";

afterEach(cleanup);
function snapshot(count = 4): ConfirmedGame {
  return {
    mode: "live", gameId: 1n, creator: "0x0000000000000000000000000000000000000001", preset: 2, maxPlayers: count, lastProgressAt: 1000n,
    blockNumber: 10, blockTimestamp: 1000, phase: "INITIAL_PEEK", activeSeat: 0, deadline: 1030n, recoveryDeadline: 0n,
    discardVersion: 1n, discardCardId: null, currentPower: 0, durations: [...PRESET_CLOCKS[2]], caboCalled: false, caboCallerSeat: 0, finalTurnsRemaining: 0,
    seats: Array.from({ length: count }, (_, seat) => ({ seat, wallet: `0x${String(seat + 1).padStart(40, "0")}`, ready: false,
      slots: Array.from({ length: 4 }, (_, slot) => ({ slot, handle: `0x${String(seat * 4 + slot + 1).padStart(64, "0")}` as Handle, instanceId: BigInt(seat * 4 + slot + 1), occupied: true })) })),
  };
}
describe("live view, privacy and shared UI", () => {
  it.each([2, 3, 4])("renders %i players in the existing table without an invented local player", count => {
    const view = projectLiveGame(snapshot(count));
    const { container } = render(<GameTable view={view}/>);
    expect(container.querySelectorAll(".player-seat")).toHaveLength(count);
    expect(container.querySelectorAll(".local-seat")).toHaveLength(0);
    expect(screen.queryByText("you")).not.toBeInTheDocument();
    expect(view.actions).toEqual([]);
    expect(view.mode).toBe("live");
  });
  it("filters plaintext to the connected viewer's initial bottom two, never ownership", () => {
    const game = snapshot();
    const all = new Map(game.seats.flatMap(seat => seat.slots.map(slot => [slot.handle, 51n] as const)));
    const own = game.seats[1];
    expect(initialPeekHandles(game, own.wallet)).toEqual(own.slots.slice(2).map(slot => slot.handle));
    const view = projectLiveGame(game, own.wallet, all);
    expect(view.players.flatMap(seat => seat.slots).filter(slot => slot.card.visibility === "private")).toHaveLength(2);
    expect(view.players[0].slots.every(slot => slot.card.visibility === "hidden")).toBe(true);
    expect(projectLiveGame({ ...game, phase: "NORMAL_SNAP" }, own.wallet, all).players.flatMap(seat => seat.slots).every(slot => slot.card.visibility === "hidden")).toBe(true);
    expect(projectLiveGame(game, game.seats[2].wallet, new Map(own.slots.map(slot => [slot.handle, 51n]))).players.flatMap(seat => seat.slots).every(slot => slot.card.visibility === "hidden")).toBe(true);
  });
  it("retains stable holes and does not reuse old plaintext after replacement", () => {
    const game = snapshot(2), old = game.seats[0].slots[2].handle;
    game.seats[0].slots[1].occupied = false;
    game.seats[0].slots[2] = { ...game.seats[0].slots[2], handle: `0x${"ab".repeat(32)}`, instanceId: 77n };
    const view = projectLiveGame(game, game.seats[0].wallet, new Map([[old, 38n]]));
    expect(view.players[0].slots.map(slot => slot.slot)).toEqual([0, 1, 2, 3]);
    expect(view.players[0].slots[1].occupied).toBe(false);
    expect(view.players[0].slots[2].card).toEqual({ visibility: "hidden" });
  });
  it("shows four-player partial chunk progress without premature results", () => {
    const game = { ...snapshot(), phase: "FINAL_REVEAL" as const, revealProgress: { verified: 1, total: 2, finalized: false } };
    const view = projectLiveGame(game);
    expect(view.revealProgress).toEqual({ verified: 1, total: 2 });
    expect(view.results).toBeUndefined();
    expect(view.players.flatMap(seat => seat.slots).every(slot => slot.card.visibility === "hidden")).toBe(true);
  });
  it("renders verified signed results and competition ties for sparse seat IDs", () => {
    const game = snapshot();
    game.seats = game.seats.filter(seat => seat.seat !== 1);
    game.phase = "FINISHED";
    game.results = [{ seat: 0, score: -1, rank: 1, winner: true }, { seat: 2, score: -1, rank: 1, winner: true }, { seat: 3, score: 0, rank: 3, winner: false }];
    game.revealedCards = [{ seat: 2, slot: 0, instanceId: "9", cardId: 38 }];
    const view = projectLiveGame(game);
    expect(view.players[1].slots[0].card).toEqual({ visibility: "public", identity: { rank: "K", suit: "hearts" } });
    render(<Results view={view}/>);
    expect(screen.getByText("Verified results · Sepolia")).toBeVisible();
    expect(screen.getAllByText("Shared winner")).toHaveLength(2);
    expect(screen.queryByText(/payout/i)).not.toBeInTheDocument();
  });
});
describe("on-chain clocks", () => {
  it.each<[Phase, number]>([["INITIAL_PEEK", 30], ["AWAITING_DRAW", 90], ["AWAITING_DECISION", 90], ["CARD_POWER", 90], ["NORMAL_SNAP", 45], ["CABO_DECISION", 30], ["AWAITING_SNAP_TRANSFER", 30], ["FINAL_SNAP", 90]])("maps Demo %s to %i seconds and reads actual contract durations", (phase, seconds) => {
    const game = { ...snapshot(), phase };
    expect(liveDuration(game)).toBe(seconds);
    expect(liveDuration({ ...game, durations: [1, 1, 1, 1, 1, 1] })).toBe(1);
  });
  it("restores from block timestamp, clamps expiry and never advances state locally", () => {
    const game = { ...snapshot(), blockTimestamp: 1020 };
    expect(liveSecondsRemaining(game)).toBe(10);
    expect(liveSecondsRemaining(game, 2.3)).toBe(8);
    expect(liveSecondsRemaining(game, 100)).toBe(0);
    expect(liveSecondsRemaining({ ...game, deadline: 0n })).toBe(0);
    expect(game.phase).toBe("INITIAL_PEEK");
  });
  it("projects pending FHE pauses and preserves recovery deadline", () => {
    const game = { ...snapshot(), phase: "PENDING_DISCLOSURE" as const, pendingResolution: { kind: 5, requestId: 9n }, recoveryDeadline: 1200n };
    const view = projectLiveGame(game);
    expect(view.paused).toBe(true);
    expect(view.status).toBe("disclosure");
    expect(view.recoveryDeadline).toBe(1200n);
    expect(view.actions).toEqual([]);
  });
});
