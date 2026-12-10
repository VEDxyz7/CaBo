import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import Home from "@/app/page";

describe("temporary CABO landing page", () => {
  it("identifies the project and explains that gameplay is unavailable", () => {
    render(<Home />);

    expect(screen.getByRole("link", { name: "CABO home" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(/keep your\s*cards close/i);
    expect(screen.getByRole("button", { name: /play cabo/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: /play cabo/i })).toHaveAccessibleDescription(
      "Coming soon. Gameplay is not available in this preview.",
    );
    expect(screen.getByText(/multiplayer, encryption, wallets, and on-chain gameplay are not connected yet/i)).toBeVisible();
    expect(screen.getByText(/no entry fees or stakes/i)).toBeVisible();
  });

  it("provides working section links and a keyboard skip target", () => {
    render(<Home />);

    for (const link of screen.getAllByRole("link")) {
      const href = link.getAttribute("href");
      expect(href).toMatch(/^#/);
      expect(document.getElementById(href!.slice(1))).not.toBeNull();
    }
    expect(screen.getByRole("link", { name: "Skip to content" })).toHaveAttribute("href", "#main-content");
    expect(screen.getByRole("navigation", { name: "Main navigation" })).toBeInTheDocument();
    expect(screen.getByRole("main")).toHaveAttribute("id", "main-content");
  });
});
