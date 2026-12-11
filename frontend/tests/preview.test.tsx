import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { PreviewClient } from "@/components/game/preview-client";
import { WalletSession } from "@/components/layout/wallet-control";
import { SCENARIOS, initialFrame, projectFrame } from "@/game/adapters/preview";
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
function open(scenario: string) { return render(<WalletSession><PreviewClient initialScenario={scenario}/></WalletSession>); }
function click(name: string | RegExp) { fireEvent.click(screen.getByRole("button", { name })); }
describe("prepared scenario projection", () => {
  it.each([0, 1, 2, 3])("isolates initial bottom-two views to perspective %i", viewer => {
    const view = projectFrame("setup", "peek", viewer);
    for (const player of view.players) for (const slot of player.slots) expect(slot.card.visibility).toBe(player.seat === viewer && slot.slot >= 2 ? "private" : "hidden");
  });
  it("withholds an opponent peek from the card owner and unrelated viewers", () => {
    expect(projectFrame("power-9", "power-result-9", 0).players[1].slots[1].card.visibility).toBe("private");
    for (const viewer of [1, 2, 3]) expect(projectFrame("power-9", "power-result-9", viewer).players[1].slots[1].card).toEqual({ visibility: "hidden" });
  });
  it("withholds the draw from everyone except its authorized viewer", () => {
    expect(projectFrame("draw", "decision", 0).drawn?.visibility).toBe("private");
    expect(projectFrame("draw", "decision", 1).drawn).toEqual({ visibility: "hidden" });
  });
  it("never grants blind-swap or transfer recipient viewing rights", () => {
    expect(projectFrame("power-11", "power-result-11", 0).players[0].slots[0].card.visibility).toBe("hidden");
    const view = projectFrame("transfer", "transferred", 1);
    expect(view.players[1].slots[0].card.visibility).toBe("hidden");
    expect(view.players[0].slots[0].occupied).toBe(false);
    expect(view.players[1].slots[0].instanceId).toBe("p0-0");
  });
  it("uses prepared penalty snapshots with hidden new instances", () => {
    const own = projectFrame("snap-own-wrong", "wrong-own", 0).players[0].slots;
    expect(own).toHaveLength(5);
    expect(own[1].instanceId).toBe("penalty-a");
    expect(own[4].card).toEqual({ visibility: "hidden" });
    const opponent = projectFrame("snap-opponent-wrong", "wrong-opponent", 0);
    expect(opponent.players[1].slots[1].occupied).toBe(false);
    expect(opponent.players[0].slots).toHaveLength(6);
  });
  it("retains public topology between storyboard frames", () => {
    const view = projectFrame("draw", "cabo-decision", 0, ["decision", "replace-wait", "replaced"]);
    expect(view.players[0].slots[0].instanceId).toBe("draw-1");
    expect(view.discard).toEqual({ rank: "Q", suit: "spades" });
    expect(view.discardVersion).toBe(8);
    expect(projectFrame("four", "draw", 0).discard).toBeNull();
  });
  it("has a reachable, well-formed finite graph for every scenario", () => {
    for (const scenario of SCENARIOS) {
      const queue = [initialFrame(scenario.id)]; const seen = new Set<string>();
      while (queue.length) {
        const frame = queue.shift()!;
        if (seen.has(frame)) continue;
        seen.add(frame);
        const view = projectFrame(scenario.id, frame, 0);
        expect(view.players).toHaveLength(scenario.players);
        expect(view.actions.length).toBeGreaterThan(0);
        for (const action of view.actions) {
          for (const group of action.targets ?? []) for (const key of group) {
            const [seat, slot] = key.split(":").map(Number);
            expect(view.players[seat]?.slots[slot]?.occupied, `${scenario.id}/${frame}/${key}`).toBe(true);
          }
          if (!action.next.startsWith("$")) queue.push(action.next);
        }
        expect(seen.size).toBeLessThan(100);
      }
      expect(seen.size).toBeGreaterThan(0);
    }
  });
});
describe("interactive game presentation", () => {
  it("shows phase-dependent actions and clears a draw on discard", () => {
    open("four");
    expect(screen.queryByRole("button", { name: "Call CABO" })).not.toBeInTheDocument();
    click("Draw a card");
    expect(screen.getByText("Private decryption pending")).toBeVisible();
    click("Show prepared private view");
    expect(screen.getByRole("img", { name: "3 of hearts" })).toBeVisible();
    click("Discard the draw"); click("Show prepared disclosure");
    expect(screen.queryByRole("button", { name: "Discard the draw" })).not.toBeInTheDocument();
    expect(screen.getByRole("img", { name: "3 of hearts" })).toBeVisible();
  });
  it("confirms and cancels a replacement before advancing", () => {
    open("draw");
    expect(screen.getByRole("button", { name: "Replace selected card" })).toBeDisabled();
    click(/Alex, slot 1: Hidden card/); click("Replace selected card");
    expect(screen.getByRole("dialog", { name: "Confirm your selection" })).toBeVisible();
    click("Cancel");
    expect(screen.getByRole("heading", { name: "A three. Keep it close?" })).toBeVisible();
    click("Replace selected card"); click("Confirm preview action"); click("Show prepared replacement");
    expect(screen.getByRole("img", { name: /Alex, slot 1: 3 of hearts/ })).toBeVisible();
    expect(screen.getByRole("img", { name: "Queen of spades" })).toBeVisible();
  });
  it.each([7, 8, 9, 10, 11, 12])("supports the power-%i selection flow", value => {
    open(`power-${value}`);
    const label = value >= 11 ? value === 11 ? "Confirm blind swap" : "Peek at selected pair" : "Peek at selected card";
    expect(screen.getByRole("button", { name: label })).toBeDisabled();
    click(value <= 8 || value >= 11 ? /Alex, slot 1: Hidden card/ : /Maya, slot 2: Hidden card/);
    if (value >= 11) click(/Maya, slot 2: Hidden card/);
    click(label); click("Confirm preview action");
    if (value === 12) { expect(screen.getByRole("button", { name: "Swap this pair" })).toBeEnabled(); click("Swap this pair"); }
    else if (value !== 11) expect(screen.getByText("For your eyes only.")).toBeVisible();
  });
  it("clears selected targets on perspective changes and isolates a peek", () => {
    open("power-9"); click(/Maya, slot 2: Hidden card/); click("Peek at selected card"); click("Confirm preview action");
    expect(screen.getByRole("img", { name: /Maya, slot 2: 9 of hearts/ })).toBeVisible();
    fireEvent.change(screen.getByLabelText("Your perspective"), { target: { value: "1" } });
    expect(screen.queryByRole("img", { name: /9 of hearts/ })).not.toBeInTheDocument();
    expect(screen.getByRole("img", { name: /Maya, slot 2: Hidden card/ })).toBeVisible();
  });
  it("only permits post-validation transfer selection and resumes saved snaps", () => {
    open("snap-opponent");
    expect(screen.queryByRole("button", { name: "Transfer selected card" })).not.toBeInTheDocument();
    click(/Maya, slot 1: Hidden card/); click("Submit selected snap"); click("Confirm preview action");
    expect(screen.getByText("Snap validation pending")).toBeVisible();
    click("Show prepared correct result");
    expect(screen.getByRole("timer")).toHaveAccessibleName("10 seconds remaining");
    click(/Alex, slot 1: Hidden card/); click("Transfer selected card"); click("Confirm preview action");
    expect(screen.getByRole("img", { name: /Alex, slot 1: Empty slot/ })).toBeVisible();
    expect(screen.getByRole("img", { name: /Maya, slot 1: Hidden card/ })).toBeVisible();
    expect(screen.getByRole("timer")).toHaveAccessibleName("9 seconds remaining");
  });
  it("offers a random-timeout example without selecting a source", () => {
    open("transfer"); click("Preview random timeout transfer");
    expect(screen.getByRole("heading", { name: "The table shifts. The clock resumes." })).toBeVisible();
  });
  it("shows explicit timeout and transaction lifecycle states without sending anything", () => {
    open("timeout");
    expect(screen.getByText("Timeout · resolution required")).toBeVisible();
    click("Show prepared timeout transfer");
    fireEvent.change(screen.getByLabelText("Explore a scenario"), { target: { value: "pending" } });
    expect(screen.getByText("Awaiting wallet confirmation")).toBeVisible();
    click("Preview rejection"); expect(screen.getByText("Request rejected")).toBeVisible();
    click("Try the example again"); click("Preview approval");
    expect(screen.getByText("Transaction submitted")).toBeVisible();
    click("Preview confirmation"); expect(screen.getByText("Transaction confirmed")).toBeVisible();
    click("Preview computation"); expect(screen.getByText("Encrypted computation pending")).toBeVisible();
  });
  it("lets the CABO caller complete a final-window snap and resume 32 seconds", () => {
    open("cabo"); click("Call CABO"); click("Show prepared final turns"); click("Open final snap example");
    click(/Maya, slot 1: Hidden card/); click("Submit final snap"); click("Confirm preview action"); click("Show prepared final snap result");
    expect(screen.getByText(/32 seconds saved/)).toBeVisible();
    click("Preview random timeout transfer");
    expect(screen.getByRole("timer")).toHaveAccessibleName("32 seconds remaining");
    expect(screen.getByText("One last chance")).toBeVisible();
  });
  it("rejects stale example without penalties and can reload the current view", () => {
    open("stale");
    expect(screen.getByText(/No card was removed and no penalty/)).toBeVisible();
    click("Load refreshed preview");
    expect(screen.getByRole("button", { name: "Submit selected snap" })).toBeDisabled();
  });
  it("shows a complete CABO, partial reveal and shared-results presentation", () => {
    open("cabo"); click("Call CABO");
    expect(screen.getByText(/Alex takes no further turns/)).toBeVisible();
    click("Show prepared final turns"); click("Open final snap example");
    expect(screen.getByRole("timer")).toHaveAccessibleName("60 seconds remaining");
    click("Preview final window closing"); click("Show prepared first chunk");
    expect(screen.getByRole("progressbar", { name: "Final reveal progress" })).toHaveAttribute("value", "1");
    click("Show prepared remaining reveal");
    expect(screen.getByText("win together")).toBeVisible();
    expect(screen.getAllByText("Shared winner")).toHaveLength(2);
    expect(screen.getByText("Empty hand · zero")).toBeVisible();
    expect(screen.getAllByText("-1")).toHaveLength(2);
  });
  it("switches scenarios and restarts without retaining a prior private draw", () => {
    open("draw");
    expect(screen.getByRole("img", { name: "3 of hearts" })).toBeVisible();
    fireEvent.change(screen.getByLabelText("Explore a scenario"), { target: { value: "two" } });
    expect(screen.queryByRole("img", { name: "3 of hearts" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Draw a card" })).toBeEnabled();
  });
});
