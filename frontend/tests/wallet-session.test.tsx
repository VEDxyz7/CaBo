import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WalletSession, useWalletSession } from "@/components/layout/wallet-control";
const address = "0x0000000000000000000000000000000000000001";
function Consumer() {
  const { connected, open, disconnect } = useWalletSession();
  return <><span>{connected?.address ?? "Disconnected"}</span><button onClick={open}>Open wallet</button><button onClick={disconnect}>Disconnect session</button></>;
}
let stop: () => void;
let listeners: Map<string, (...args: unknown[]) => void>;
let request: ReturnType<typeof vi.fn>;
beforeEach(() => {
  localStorage.clear(); listeners = new Map();
  request = vi.fn(async ({ method }: { method: string }) => {
    if (method === "eth_chainId") return "0xaa36a7";
    if (method === "eth_accounts" || method === "eth_requestAccounts") return [address];
    throw new Error(`Unsupported wallet method ${method}`);
  });
  const provider = { request, on: (name: string, fn: (...args: unknown[]) => void) => listeners.set(name, fn), removeListener: (name: string) => listeners.delete(name) };
  const announce = () => window.dispatchEvent(new CustomEvent("eip6963:announceProvider", { detail: { info: { uuid: "wallet", name: "Test Wallet", icon: "", rdns: "test.wallet" }, provider } }));
  window.addEventListener("eip6963:requestProvider", announce);
  stop = () => window.removeEventListener("eip6963:requestProvider", announce);
});
afterEach(() => { cleanup(); stop(); localStorage.clear(); });
describe("ethers wallet session continuity", () => {
  it("restores an authorized Sepolia wallet without requesting accounts or a signature", async () => {
    localStorage.setItem("cabo-wallet-rdns", "test.wallet");
    render(<WalletSession><Consumer/></WalletSession>);
    await screen.findByText(address);
    expect(request.mock.calls.map(([arg]) => arg.method)).not.toContain("eth_requestAccounts");
    expect(request.mock.calls.map(([arg]) => arg.method).some(method => /sign|send/i.test(method))).toBe(false);
    await waitFor(() => expect(listeners.size).toBe(3));
  });
  it.each(["accountsChanged", "chainChanged", "disconnect"])("invalidates the session and remembered account on %s", async event => {
    localStorage.setItem("cabo-wallet-rdns", "test.wallet");
    render(<WalletSession><Consumer/></WalletSession>);
    await screen.findByText(address);
    await waitFor(() => expect(listeners.has(event)).toBe(true));
    act(() => listeners.get(event)?.([]));
    expect(screen.getByText("Disconnected")).toBeVisible();
    expect(localStorage.getItem("cabo-wallet-rdns")).toBeNull();
    await waitFor(() => expect(listeners.size).toBe(0));
  });
  it("does not restore a wallet on another chain", async () => {
    localStorage.setItem("cabo-wallet-rdns", "test.wallet");
    request.mockImplementation(async ({ method }) => method === "eth_chainId" ? "0x1" : [address]);
    render(<WalletSession><Consumer/></WalletSession>);
    await waitFor(() => expect(request).toHaveBeenCalledWith({ method: "eth_chainId" }));
    expect(screen.getByText("Disconnected")).toBeVisible();
  });
  it("clears reconnect preference on explicit disconnect", async () => {
    localStorage.setItem("cabo-wallet-rdns", "test.wallet");
    render(<WalletSession><Consumer/></WalletSession>);
    await screen.findByText(address);
    fireEvent.click(screen.getByRole("button", { name: "Disconnect session" }));
    expect(screen.getByText("Disconnected")).toBeVisible();
    expect(localStorage.getItem("cabo-wallet-rdns")).toBeNull();
  });
});
