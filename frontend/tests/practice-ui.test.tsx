import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PracticeClient } from "@/components/game/practice-client";

const randomState = vi.hoisted(() => ({ word: 17, scripted: [] as number[], forceStarter: false }));
vi.mock("@/game/practice/random", () => ({ secureRandomInt: (limit: number) => {
  if (limit === 52 && randomState.scripted.length) return randomState.scripted.shift()!;
  if (randomState.forceStarter && limit !== 52) return limit === 0x1000000 ? 12345 : limit - 1 === 1 ? 0 : limit - 1;
  randomState.word = (Math.imul(randomState.word, 1664525) + 1013904223) >>> 0;
  return Math.floor(randomState.word / 0x100000000 * limit);
} }));
beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(100000); randomState.word = 17; randomState.scripted = []; randomState.forceStarter = false; });
afterEach(() => { vi.useRealTimers(); });
const advance = async (ms = 1500) => { await act(async () => { vi.advanceTimersByTime(ms); }); };
function enabled(name: RegExp) { return screen.queryAllByRole<HTMLButtonElement>("button", { name }).find(button => !button.disabled); }

describe("playable practice interface", () => {
  it("offers 1–3 bots, all difficulties, casual/standard clocks, and no wallet or scenario selector", () => {
    render(<PracticeClient/>);
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument(); expect(screen.queryByRole("button", { name: /wallet/i })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^1 bot/ })); fireEvent.click(screen.getByRole("button", { name: /^hard/i })); fireEvent.click(screen.getByRole("button", { name: /^Standard clocks/ }));
    expect(screen.getByRole("button", { name: /^1 bot/ })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "Start game" }));
    expect(screen.getAllByRole("region", { name: /'s hand|Your hand/ })).toHaveLength(2); expect(screen.getByRole("timer")).toHaveTextContent("0:15");
    expect(screen.getByRole("button", { name: "Ready · hide my cards" })).toBeEnabled();
    const local = screen.getByRole("region", { name: "Your hand" }); expect(local.querySelectorAll(".is-face-up")).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "Ready · hide my cards" })); expect(local.querySelectorAll(".is-face-up")).toHaveLength(0);
  });
  it("supports restart confirmation, a fresh randomized deal, cancel and exit back to setup", () => {
    render(<PracticeClient/>); fireEvent.click(screen.getByRole("button", { name: "Start game" }));
    const first = screen.getByRole("region", { name: "Your hand" }).textContent;
    fireEvent.click(screen.getByRole("button", { name: "Restart" }));
    fireEvent.click(screen.getByRole("button", { name: "Keep playing" })); expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Restart" })); fireEvent.click(screen.getByRole("button", { name: "Restart match" }));
    expect(screen.getByRole("region", { name: "Your hand" }).textContent).not.toBe(first);
    fireEvent.click(screen.getByRole("button", { name: "Exit" })); fireEvent.click(screen.getByRole("button", { name: "Exit to setup" }));
    expect(screen.getByRole("button", { name: "Start game" })).toBeVisible();
  });
  it.each([1, 2, 3])("plays a full human-interface match against %i automatic bots, then rematches", async bots => {
    render(<PracticeClient/>); fireEvent.change(screen.getByLabelText("Your name"), { target: { value: "Alex" } });
    fireEvent.click(screen.getByRole("button", { name: new RegExp(`^${bots} bot`) })); fireEvent.click(screen.getByRole("button", { name: "Start game" }));
    expect(screen.getAllByRole("region", { name: /'s hand|Your hand/ })).toHaveLength(bots + 1);
    fireEvent.click(screen.getByRole("button", { name: "Ready · hide my cards" }));
    let humanDrew = false; let replaced = false;
    for (let step = 0; step < 240 && !screen.queryByRole("button", { name: "Rematch · new cards" }); step++) {
      let button = enabled(/^Draw a card$/);
      if (button) { fireEvent.click(button); humanDrew = true; }
      else if ((button = enabled(/^Discard drawn card$/))) {
        if (!replaced) {
          const local = screen.getByRole("region", { name: "Alex's hand" });
          const slot = within(local).queryAllByRole("button", { name: /selectable/ })[0];
          if (slot) { fireEvent.click(slot); fireEvent.click(screen.getByRole("button", { name: "Replace selected card" })); replaced = true; }
          else fireEvent.click(button);
        } else fireEvent.click(button);
      } else if ((button = enabled(/^(Skip power|Done · hide the card|Keep this pair|Call CABO|Continue|Finish snap window|Finish & reveal)$/))) fireEvent.click(button);
      else if (screen.queryByRole("button", { name: "Transfer selected card" })) {
        const local = screen.getByRole("region", { name: "Alex's hand" }); const source = within(local).queryAllByRole("button", { name: /selectable/ })[0];
        if (source) { fireEvent.click(source); fireEvent.click(screen.getByRole("button", { name: "Transfer selected card" })); }
      }
      await advance();
    }
    expect(humanDrew).toBe(true); expect(replaced).toBe(true);
    expect(screen.getByRole("button", { name: "Rematch · new cards" })).toBeVisible();
    expect(screen.getByLabelText("Final rankings").querySelectorAll(".ranking-row")).toHaveLength(bots + 1);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Table history +" })); expect(screen.getByRole("list", { name: "Gameplay history" })).toHaveTextContent(/called CABO/);
    fireEvent.click(screen.getByRole("button", { name: "Rematch · new cards" })); expect(screen.getByRole("button", { name: "Ready · hide my cards" })).toBeVisible();
  }, 20000);
});


async function startControlledDraw(rankIndex: number, opponentFirst = 12, standard = false) {
  // Only the RNG is controlled: all actions and outcomes use the real engine.
  randomState.forceStarter = true;
  randomState.scripted = [0, 1, 4, 5, opponentFirst, 11, 12, 12, rankIndex, 8, 9];
  render(<PracticeClient/>);
  fireEvent.change(screen.getByLabelText("Your name"), { target: { value: "Alex" } });
  fireEvent.click(screen.getByRole("button", { name: /^1 bot/ }));
  fireEvent.click(screen.getByRole("button", { name: /^hard/i }));
  if (standard) fireEvent.click(screen.getByRole("button", { name: /^Standard clocks/ }));
  fireEvent.click(screen.getByRole("button", { name: "Start game" }));
  fireEvent.click(screen.getByRole("button", { name: "Ready · hide my cards" }));
  await advance();
  fireEvent.click(screen.getByRole("button", { name: "Draw a card" }));
  fireEvent.click(screen.getByRole("button", { name: "Discard drawn card" }));
}
const selectSlot = (name: string, slot: number) => fireEvent.click(screen.getByRole("button", { name: new RegExp(`^${name}, slot ${slot}:.*selectable`) }));
describe("practice controls execute real powers and snaps", () => {
  it.each(["7", "8", "9", "10", "J", "Q"])("executes %s through actual target selection and hides the authorized results afterward", async rank => {
    await startControlledDraw(["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"].indexOf(rank), 4);
    if (["7", "8", "J", "Q"].includes(rank)) selectSlot("Alex", 1); else selectSlot("Sage", 1);
    if (["J", "Q"].includes(rank)) selectSlot("Sage", 1);
    if (rank === "J") {
      fireEvent.click(screen.getByRole("button", { name: "Blind swap selected pair" }));
    } else {
      fireEvent.click(screen.getByRole("button", { name: "Peek at selection" }));
      const local = screen.getByRole("region", { name: "Alex's hand" }); const other = screen.getByRole("region", { name: "Sage's hand" });
      expect(local.querySelectorAll(".is-face-up").length + other.querySelectorAll(".is-face-up").length).toBe(rank === "Q" ? 2 : 1);
      fireEvent.click(screen.getByRole("button", { name: rank === "Q" ? "Swap this pair" : "Done · hide the card" }));
    }
    expect(screen.getByRole("heading", { name: "Snap window" })).toBeVisible();
    for (const region of screen.getAllByRole("region", { name: /'s hand/ })) expect(region.querySelectorAll(".is-face-up")).toHaveLength(0);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
  it.each([
    { own: true, correct: true }, { own: true, correct: false },
    { own: false, correct: true }, { own: false, correct: false },
  ])("resolves own=$own correct=$correct snap dynamically, including penalties and post-validation source selection", async ({ own, correct }) => {
    await startControlledDraw(4, correct ? 4 : 1);
    selectSlot(own ? "Alex" : "Sage", own && correct ? 3 : 1);
    fireEvent.click(screen.getByRole("button", { name: "Snap selected card" }));
    if (!correct) {
      expect(screen.getByRole("region", { name: "Alex's hand" })).toHaveTextContent(own ? "5 cards" : "6 cards");
      if (!own) expect(screen.getByRole("img", { name: "Sage, slot 1: Empty slot" })).toBeVisible();
      expect(screen.queryByRole("button", { name: "Transfer selected card" })).not.toBeInTheDocument();
    } else if (own) expect(screen.getByRole("img", { name: "Alex, slot 3: Empty slot" })).toBeVisible();
    else {
      expect(screen.getByRole("heading", { name: "Choose a card to transfer" })).toBeVisible();
      const transfer = screen.getByRole("button", { name: "Transfer selected card" }); expect(transfer).toBeDisabled();
      selectSlot("Alex", 1); fireEvent.click(transfer);
      expect(screen.getByRole("img", { name: "Alex, slot 1: Empty slot" })).toBeVisible();
      expect(screen.getByRole("region", { name: "Sage's hand" }).querySelectorAll(".is-face-up")).toHaveLength(0);
      expect(screen.getByRole("heading", { name: "Snap window" })).toBeVisible();
    }
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
  it("displays the ten-second transfer timer and resumes saved snap time after a real source choice", async () => {
    await startControlledDraw(4, 4, true); await advance(2000);
    selectSlot("Sage", 1); fireEvent.click(screen.getByRole("button", { name: "Snap selected card" }));
    expect(screen.getByRole("timer")).toHaveTextContent("0:10"); await advance(2000);
    expect(screen.getByRole("timer")).toHaveTextContent("0:08");
    selectSlot("Alex", 1); fireEvent.click(screen.getByRole("button", { name: "Transfer selected card" }));
    expect(screen.getByRole("timer")).toHaveTextContent("0:13");
  });
  it("cancels a replacement selection without discarding or changing the hand", async () => {
    randomState.forceStarter = true; randomState.scripted = [0, 1, 4, 5, 12, 12, 12, 12, 0];
    render(<PracticeClient/>); fireEvent.click(screen.getByRole("button", { name: /^1 bot/ })); fireEvent.click(screen.getByRole("button", { name: "Start game" })); fireEvent.click(screen.getByRole("button", { name: "Ready · hide my cards" })); await advance();
    fireEvent.click(screen.getByRole("button", { name: "Draw a card" })); selectSlot("You", 1);
    fireEvent.click(screen.getByRole("button", { name: "Cancel selection" }));
    expect(screen.getByRole("button", { name: "Replace selected card" })).toBeDisabled(); expect(screen.getByRole("button", { name: "Discard drawn card" })).toBeEnabled();
    expect(screen.getByRole("region", { name: "Your hand" })).toHaveTextContent("4 cards");
  });
});
