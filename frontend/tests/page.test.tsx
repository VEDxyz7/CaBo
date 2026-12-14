import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import Home from "@/app/page";
import RulesPage from "@/app/how-to-play/page";
import { WalletSession } from "@/components/layout/wallet-control";
import { LobbyClient } from "@/components/game/lobby-client";
import { LiveClient } from "@/components/game/live-client";
const navigation = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => navigation }));
describe("CABO routes", () => {
  it("routes primary play to real local practice and labels on-chain status", () => {
    render(<WalletSession><Home/></WalletSession>);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent('CABO');
    const invitation=screen.getByRole('navigation',{name:'Final invitation'});
    expect(screen.getAllByRole("link", { name: "Play CABO" })).toHaveLength(1);
    expect(invitation.querySelector('a')).toHaveAttribute('href','/play');
    expect(invitation.querySelectorAll('a')).toHaveLength(2);
    expect(screen.getByRole('link', {name:'How to play'})).toHaveAttribute('href','/how-to-play');
    expect(screen.queryByText('The Emerald Chamber')).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Skip to final invitation" })).toHaveAttribute("href", "#reveal");
    expect(screen.queryByRole('button',{name:/pause|motion/i})).not.toBeInTheDocument();
  });
  it("provides accessible rules anchors and visual card values", () => {
    render(<WalletSession><RulesPage/></WalletSession>);
    for (const anchor of screen.getByRole("navigation", { name: "Rules sections" }).querySelectorAll("a")) expect(document.querySelector(anchor.getAttribute("href")!)).not.toBeNull();
    expect(screen.getByRole("img", { name: "King of hearts" })).toBeVisible();
    expect(screen.getByText(/1, 1, 3, 4/)).toBeVisible();
  });
  it("creates a local lobby, adds guests and opens a chosen table", () => {
    render(<WalletSession><LobbyClient/></WalletSession>);
    fireEvent.click(screen.getByRole("button", { name: "2 players" }));
    fireEvent.click(screen.getByRole("button", { name: "Create preview room" }));
    expect(screen.getByRole("button", { name: "Start preview game" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Add preview guest" }));
    fireEvent.click(screen.getByRole("button", { name: "Start preview game" }));
    expect(navigation.push).toHaveBeenCalledWith("/preview?scenario=two");
  });
  it("validates a join ID and can leave the prepared room", () => {
    render(<WalletSession><LobbyClient/></WalletSession>);
    fireEvent.click(screen.getByRole("tab", { name: "Join a room" }));
    fireEvent.change(screen.getByLabelText("Preview game ID"), { target: { value: "bad-id" } });
    fireEvent.click(screen.getByRole("button", { name: "Join preview room" }));
    expect(screen.getByRole("alert")).toHaveTextContent(/numeric preview game ID/);
    fireEvent.change(screen.getByLabelText("Preview game ID"), { target: { value: "CABO-987" } });
    fireEvent.click(screen.getByRole("button", { name: "Join preview room" }));
    expect(screen.getByRole("heading", { name: "CABO-987" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Leave preview room" }));
    expect(screen.getByRole("button", { name: "Join preview room" })).toBeEnabled();
  });
  it("keeps live mode read-only and free of simulated results", () => {
    render(<WalletSession><LiveClient/></WalletSession>);
    expect(screen.getByRole("button", { name: "Read public state" })).toBeDisabled();
    expect(screen.getByText("Connect a wallet to play the Sepolia demo.")).toBeVisible();
    expect(screen.queryByRole("button", { name: /Draw a card/ })).not.toBeInTheDocument();
    expect(screen.getByText(/freely minted mock cUSDT/)).toBeVisible();
    expect(screen.getByText("Connect and verify the demo wallet")).toBeVisible();
  });
});
