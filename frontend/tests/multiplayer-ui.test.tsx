import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { multiplayerFixture, gameFixture } from "./helpers/multiplayer";
vi.mock("@/components/layout/wallet-control", () => ({ WalletControl: () => <button>Wallet connection</button>, shortAddress: (value: string) => value.slice(0, 6) }));
import { MultiplayerSession, type SessionDependencies } from "@/game/live/session";
import { MultiplayerTable } from "@/components/game/multiplayer-client";
beforeEach(() => { localStorage.clear(); window.history.replaceState(null, "", "/lobby"); });
afterEach(() => { cleanup(); localStorage.clear(); window.history.replaceState(null, "", "/"); });
async function renderGame(f: ReturnType<typeof multiplayerFixture>) {
  window.history.replaceState(null, "", "/live?game=1");
  render(<MultiplayerTable session={f.session}/>);
  await screen.findByRole("region", { name: "Interactive Sepolia table" });
  await waitFor(() => expect(screen.getByRole("button", { name: "Create multiplayer lobby" })).toBeEnabled());
}
async function confirm() {
  const modal = await screen.findByRole("dialog", { name: "Confirm multiplayer action" });
  fireEvent.click(within(modal).getByRole("button", { name: "Confirm action" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  await waitFor(() => expect(screen.getByText("Action completed")).toBeVisible());
}
function mockTokenScreen(phase: "LOBBY" | "FINISHED" = "LOBBY") {
  const f = multiplayerFixture(2, phase); f.session.dispose();
  f.verify.mockResolvedValue({ enabled: true, mode: "mock-token", stakeBaseUnits: 1000000n, reason: "Verified mock-token fixture", blockNumber: 1 });
  f.game.stake = 1000000n;
  f.game.seats.forEach(seat => { seat.fundingStatus = 2; });
  const tokenOperations: NonNullable<SessionDependencies["tokenOperations"]> = {
    acquire: vi.fn(async () => ({ amount: 5000000n, mintTransactionHash: "mint", approvalTransactionHash: "approve", wrapTransactionHash: "wrap" })),
    approve: vi.fn(async () => ({ expiresAt: 4600n, transactionHash: "operator" })),
    operator: vi.fn(async () => true),
    balance: vi.fn(async () => ({ handle: `0x${"34".repeat(32)}` as `0x${string}`, balance: 5000000n, decimals: 6 })),
  };
  f.session = new MultiplayerSession(f.wallet, { verify: f.verify, read: f.read, fhe: f.fhe, context: async () => f.game.liveContext!, tokenOperations });
  return { f, tokenOperations };
}
describe("multiplayer screens with prepared RPC receipts", () => {
  it("uses explicit demo-token confirmation and keeps private balance hidden until requested", async () => {
    const { f, tokenOperations } = mockTokenScreen(); await renderGame(f);
    expect(screen.getByText("Hidden")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Get 5 demo cUSDT" }));
    const modal = await screen.findByRole("dialog", { name: "Confirm test-token setup" });
    expect(within(modal).getByText(/no real-money value/)).toBeVisible();
    expect(tokenOperations.acquire).not.toHaveBeenCalled();
    fireEvent.click(within(modal).getByRole("button", { name: "Confirm test-token setup" }));
    await waitFor(() => expect(tokenOperations.acquire).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByRole("button", { name: "View private demo balance" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "View private demo balance" }));
    await screen.findByText("5.0 mock cUSDT"); f.session.dispose();
  });
  it("shows a finished winner's claim and removes it after its confirmed receipt", async () => {
    const { f } = mockTokenScreen("FINISHED");
    f.game.results = [{ seat: 0, score: -1, rank: 1, winner: true }, { seat: 1, score: 2, rank: 2, winner: false }];
    await renderGame(f);
    f.steps.push({ method: "claimPayout", args: [1n], next: { ...f.game, liveContext: { ...f.game.liveContext!, claimedSeats: [0] } } });
    fireEvent.click(screen.getByRole("button", { name: "Claim demo tokens" })); await confirm();
    expect(screen.queryByRole("button", { name: "Claim demo tokens" })).not.toBeInTheDocument();
    expect(f.transactions.map(tx => tx.method)).toEqual(["claimPayout"]); f.session.dispose();
  });
  it("shows each shared winner's payout separately and waits for all claims", async () => {
    const { f } = mockTokenScreen("FINISHED");
    f.game.results = [{ seat: 0, score: -1, rank: 1, winner: true }, { seat: 1, score: -1, rank: 1, winner: true }];
    f.game.demoPayouts = [{ seat: 0, amount: 1000000n }, { seat: 1, amount: 1000000n }];
    await renderGame(f);
    const payouts = screen.getByRole("region", { name: "Mock-token payouts" });
    expect(within(payouts).getAllByText("1.0 mock cUSDT · Available · claim required")).toHaveLength(2);
    expect(screen.getByRole("heading", { name: "Game finished · mock-token claims pending" })).toBeVisible();
    f.steps.push({ method: "claimPayout", next: { ...f.game, liveContext: { ...f.game.liveContext!, claimedSeats: [0] } } });
    fireEvent.click(screen.getByRole("button", { name: "Claim demo tokens" })); await confirm();
    expect(screen.getByRole("heading", { name: "Game finished · mock-token claims pending" })).toBeVisible();
    expect(screen.getByText(/Your mock-cUSDT payout is confirmed/)).toBeVisible();
    f.game = { ...f.game, liveContext: { ...f.game.liveContext!, claimedSeats: [0, 1] } };
    await act(async () => { await f.session.refresh(1n); });
    expect(screen.getByRole("heading", { name: "Mock-token payouts complete" })).toBeVisible(); f.session.dispose();
  });
  it("never attributes an occupied seat's paid allocation to a spectator", async () => {
    const { f } = mockTokenScreen("FINISHED");
    f.game.seats[0].wallet = "0x" + "99".repeat(20);
    f.game.results = [{ seat: 0, score: -1, rank: 1, winner: true }, { seat: 1, score: 20, rank: 2, winner: false }];
    f.game.demoPayouts = [{ seat: 0, amount: 2000000n }];
    f.game.liveContext!.claimedSeats = [0]; await renderGame(f);
    expect(screen.getByRole("heading", { name: "Mock-token payouts complete" })).toBeVisible();
    expect(screen.queryByText(/Your mock-cUSDT payout is confirmed/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Claim demo tokens" })).not.toBeInTheDocument(); f.session.dispose();
  });
  it.each([2, 3, 4])("renders %i occupied seats and executes a draw through wallet confirmation and FHE resolution", async count => {
    const f = multiplayerFixture(count); await renderGame(f);
    expect(screen.getAllByText("Occupied seat")).toHaveLength(count);
    f.steps.push({ method: "drawCard", next: gameFixture(count, "PENDING_DISCLOSURE") }, { method: "resolveDisclosure", next: gameFixture(count, "AWAITING_DECISION") });
    fireEvent.click(screen.getByRole("button", { name: "Draw a card" })); await confirm();
    expect(f.transactions.map(tx => tx.method)).toEqual(["drawCard", "resolveDisclosure"]);
    expect(screen.getByRole("button", { name: "Discard drawn card" })).toBeEnabled();
  });
  it("submits exactly the selected occupied slot for replacement", async () => {
    const f = multiplayerFixture(4, "AWAITING_DECISION"); await renderGame(f);
    fireEvent.click(screen.getByRole("button", { name: "Replace selected card" }));
    fireEvent.click(screen.getByRole("button", { name: "You, slot 1: Hidden card, selectable" }));
    f.steps.push({ method: "replaceCard", args: [1n, 0n, 1n], next: gameFixture(4, "PENDING_DISCLOSURE") }, { method: "resolveDisclosure", next: gameFixture(4, "NORMAL_SNAP") });
    fireEvent.click(screen.getByRole("button", { name: "Confirm selection" })); await confirm();
    expect(f.transactions[0].method).toBe("replaceCard");
  });
  it("creates the selected player-count lobby without token flows", async () => {
    const f = multiplayerFixture(3, "LOBBY");
    f.game = { ...f.game, seats: [] }; render(<MultiplayerTable session={f.session}/>);
    const create = await screen.findByRole("button", { name: "Create multiplayer lobby" });
    await waitFor(() => expect(create).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "3 players" }));
    f.steps.push({ method: "createGame", args: [[3n, 0n, 2n]], next: f.game });
    fireEvent.click(create);
    await screen.findByText("Action completed"); expect(f.transactions).toHaveLength(1);
    expect(window.location.search).toBe("?game=1");
  });
  it("returns finished games to a fresh lobby without a refund or payout transaction", async () => {
    const f = multiplayerFixture(2, "FINISHED");
    f.game.results = [{ seat: 0, score: -1, rank: 1, winner: true }, { seat: 1, score: 2, rank: 2, winner: false }];
    await renderGame(f);
    fireEvent.click(screen.getByRole("button", { name: "Return to multiplayer lobby" }));
    expect(screen.queryByRole("region", { name: "Interactive Sepolia table" })).not.toBeInTheDocument();
    expect(window.location.pathname).toBe("/lobby"); expect(localStorage.getItem("cabo-live-game")).toBeNull();
    expect(f.transactions).toHaveLength(0);
  });
  it("disables writes for the configured incompatible deployment", async () => {
    const f = multiplayerFixture(); f.verify.mockResolvedValue({ enabled: false, reason: "Funded deployment dependency", blockNumber: 1 });
    render(<MultiplayerTable session={f.session}/>);
    await screen.findByText("Funded deployment dependency");
    expect(screen.getByRole("button", { name: "Create multiplayer lobby" })).toBeDisabled();
    expect(f.transactions).toHaveLength(0);
  });
});
