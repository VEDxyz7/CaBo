import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { PlayingCard } from "@/components/game/playing-card";
import { GameTable } from "@/components/game/game-table";
import { projectFrame } from "@/game/adapters/preview";
describe("card visibility and slot topology", () => {
  it("renders a readable rank and suit for a permitted card", () => {
    const { container } = render(<PlayingCard card={{ visibility: "private", identity: { rank: "K", suit: "hearts" } }}/>);
    expect(screen.getByRole("img", { name: "King of hearts" })).toBeVisible();
    expect(container.querySelector(".is-red")).not.toBeNull();
  });
  it("puts no identity in hidden-card text, labels or data attributes", () => {
    const { container } = render(<PlayingCard card={{ visibility: "hidden" }}/>);
    expect(screen.getByRole("img", { name: "Hidden card" })).toBeVisible();
    expect(container.textContent).not.toMatch(/[♥♠♦♣KQJ]/);
    expect(container.innerHTML).not.toMatch(/identity|hearts|spades|diamonds|clubs/);
  });
  it("retains an empty slot and every occupied position after a snap", () => {
    const before = projectFrame("four", "snap-own", 0);
    const after = projectFrame("four", "own-correct", 0);
    const { rerender } = render(<GameTable view={before}/>);
    const preserved = screen.getByTestId("slot-0-3");
    rerender(<GameTable view={after}/>);
    expect(screen.getByTestId("slot-0-3")).toBe(preserved);
    expect(screen.getByRole("img", { name: "Alex, slot 3: Empty slot" })).toBeVisible();
    expect(after.players[0].slots[3].instanceId).toBe(before.players[0].slots[3].instanceId);
  });
  it("renders all expanded slots, including holes, without compacting", () => {
    const view = projectFrame("expanded", "expanded", 0);
    render(<GameTable view={view}/>);
    expect(view.players[0].slots).toHaveLength(8);
    expect(screen.getByRole("img", { name: "Alex, slot 2: Empty slot" })).toBeVisible();
    expect(screen.getByRole("img", { name: "Alex, slot 6: Empty slot" })).toBeVisible();
    expect(screen.getByTestId("slot-0-7")).toBeVisible();
  });
  it.each([2, 3, 4])("renders %i-player responsive topology with the viewer at the bottom", count => {
    const scenario = count === 2 ? "two" : count === 3 ? "three" : "four";
    const view = projectFrame(scenario, "draw", count - 1);
    const { container } = render(<GameTable view={view}/>);
    expect(container.querySelectorAll(".player-seat")).toHaveLength(count);
    expect(container.querySelector(".seat-south")).toHaveAccessibleName(`${view.players[count - 1].name}'s hand`);
  });
});
