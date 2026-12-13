import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ConfirmedGame, Handle } from "@/lib/web3/contracts";
import type { ConnectedWallet } from "@/lib/web3/wallet";
const mocks = vi.hoisted(() => ({ wallet: null as ConnectedWallet | null, read: vi.fn(), decrypt: vi.fn(), publicDecrypt: vi.fn() }));
vi.mock("@/components/layout/wallet-control", () => ({ useWalletSession: () => ({ connected: mocks.wallet }), WalletControl: () => <button>Wallet connection</button>, shortAddress: (s: string) => s.slice(0, 6) }));
vi.mock("@/game/adapters/live", () => ({ createLiveReadAdapter: () => ({ gameAddress: "0x0000000000000000000000000000000000000001", readGameState: mocks.read }) }));
vi.mock("@/lib/web3/contracts", async original => ({ ...await original<typeof import("@/lib/web3/contracts")>(), subscribeGameEvents: async () => async () => {} }));
vi.mock("@/lib/web3/zama", () => ({ createZamaFheClient: ({ onPrivateProgress }: { onPrivateProgress: (s: string) => void }) => ({ privateDecrypt: (...args: unknown[]) => { onPrivateProgress("wallet"); return mocks.decrypt(...args); }, publicDecrypt: mocks.publicDecrypt }) }));
import { LiveClient } from "@/components/game/live-client";
let game: ConfirmedGame;
beforeEach(() => {
  localStorage.clear(); window.history.replaceState(null, "", "/live?game=1");
  mocks.wallet = { address: "0x0000000000000000000000000000000000000001", info: { uuid: "test" }, provider: {} } as ConnectedWallet;
  game = { mode: "live", gameId: 1n, creator: mocks.wallet.address, preset: 2, maxPlayers: 2, lastProgressAt: 1000n, blockNumber: 1, blockTimestamp: 1000, phase: "INITIAL_PEEK", activeSeat: 0, deadline: 1030n, recoveryDeadline: 0n, discardVersion: 0n, discardCardId: null, currentPower: 0, durations: [30, 90, 45, 30, 30, 90], caboCalled: false, caboCallerSeat: 0, finalTurnsRemaining: 0,
    seats: [0, 1].map(seat => ({ seat, wallet: `0x${String(seat + 1).padStart(40, "0")}`, ready: false, slots: [0, 1, 2, 3].map(slot => ({ slot, handle: `0x${String(seat * 4 + slot).padStart(64, "0")}` as Handle, instanceId: BigInt(seat * 4 + slot + 1), occupied: true })) })) };
  mocks.read.mockReset().mockImplementation(async () => game);
  mocks.decrypt.mockReset().mockImplementation(async () => new Map(game.seats[0].slots.slice(2).map(slot => [slot.handle, 38n])));
  mocks.publicDecrypt.mockReset();
});
afterEach(() => { cleanup(); localStorage.clear(); window.history.replaceState(null, "", "/"); });
async function load() {
  const result = render(<LiveClient/>);
  await screen.findByRole("button", { name: "Privately view bottom two" });
  return result;
}
describe("live screen recovery and private views", () => {
  it("uses the incoming private client with only permitted bottom handles and no public decryption", async () => {
    await load();
    fireEvent.click(screen.getByRole("button", { name: "Privately view bottom two" }));
    await screen.findByText(/Private view ready/);
    expect(mocks.decrypt).toHaveBeenCalledWith(expect.objectContaining({ chainId: 11155111, viewer: mocks.wallet!.address, gameId: 1n }), game.seats[0].slots.slice(2).map(slot => slot.handle));
    expect(mocks.publicDecrypt).not.toHaveBeenCalled();
    expect(screen.getAllByRole("img", { name: /You, slot.*King of hearts/ })).toHaveLength(2);
    expect(screen.queryByRole("button", { name: /Draw a card|Claim|Stake|Join game/ })).not.toBeInTheDocument();
  });
  it("blocks duplicate private requests and hides results on disconnect", async () => {
    let resolve!: (result: Map<Handle, bigint>) => void;
    mocks.decrypt.mockImplementation(() => new Promise(r => { resolve = r; }));
    const rendered = await load();
    fireEvent.click(screen.getByRole("button", { name: "Privately view bottom two" }));
    expect(screen.getByRole("button", { name: "Private view in progress…" })).toBeDisabled();
    expect(mocks.decrypt).toHaveBeenCalledOnce();
    mocks.wallet = null; rendered.rerender(<LiveClient/>);
    await act(async () => resolve(new Map(game.seats[0].slots.slice(2).map(slot => [slot.handle, 38n]))));
    expect(screen.queryByRole("img", { name: /King of hearts/ })).not.toBeInTheDocument();
  });
  it("discards delayed decryption when the on-chain phase has changed", async () => {
    await load();
    mocks.decrypt.mockImplementation(async () => {
      const values = new Map(game.seats[0].slots.slice(2).map(slot => [slot.handle, 38n]));
      game = { ...game, phase: "NORMAL_SNAP", blockNumber: 2 };
      return values;
    });
    fireEvent.click(screen.getByRole("button", { name: "Privately view bottom two" }));
    await screen.findByText(/private result was discarded/);
    expect(screen.queryByRole("img", { name: /King of hearts/ })).not.toBeInTheDocument();
  });
  it("shows a safe retry message for declined signatures without logging the raw error", async () => {
    await load();
    mocks.decrypt.mockRejectedValueOnce(new Error("SECRET PLAINTEXT FROM PROVIDER"));
    fireEvent.click(screen.getByRole("button", { name: "Privately view bottom two" }));
    await screen.findByText(/signature declined/);
    expect(screen.queryByText(/SECRET/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Privately view bottom two" })).toBeEnabled();
  });
  it("removes private faces when offline and resynchronizes when online", async () => {
    await load();
    fireEvent.click(screen.getByRole("button", { name: "Privately view bottom two" }));
    await screen.findByText(/Private view ready/);
    act(() => window.dispatchEvent(new Event("offline")));
    expect(screen.queryByRole("img", { name: /King of hearts/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Privately view bottom two" })).not.toBeInTheDocument();
    act(() => window.dispatchEvent(new Event("online")));
    await screen.findByRole("button", { name: "Privately view bottom two" });
  });
  it("reports RPC failure and recovers with confirmed state, never fixtures", async () => {
    await load();
    mocks.read.mockRejectedValueOnce(new Error("PRIVATE RPC CREDENTIAL"));
    act(() => window.dispatchEvent(new Event("online")));
    await screen.findByRole("alert");
    expect(screen.queryByText(/PRIVATE RPC CREDENTIAL/)).not.toBeInTheDocument();
    act(() => window.dispatchEvent(new Event("online")));
    await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
  });
});
