import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Countdown, secondsRemaining } from "@/components/game/countdown";
afterEach(() => vi.useRealTimers());
describe("clock presentation", () => {
  it("counts down without changing phase or automatically resolving a timeout", () => {
    vi.useFakeTimers();
    render(<Countdown remaining={5} duration={5} resetKey="decision"/>);
    expect(screen.getByRole("timer")).toHaveAccessibleName("5 seconds remaining");
    act(() => vi.advanceTimersByTime(6_000));
    expect(screen.getByRole("timer")).toHaveAccessibleName("0 seconds remaining");
    expect(screen.getByText(/resolution required/)).toBeVisible();
  });
  it("preserves local elapsed time across pause and resume", () => {
    vi.useFakeTimers();
    const { rerender } = render(<Countdown remaining={40} duration={40} resetKey="draw" running/>);
    act(() => vi.advanceTimersByTime(3_000));
    rerender(<Countdown remaining={40} duration={40} resetKey="draw" running={false}/>);
    act(() => vi.advanceTimersByTime(8_000));
    expect(screen.getByRole("timer")).toHaveAccessibleName("37 seconds remaining");
    rerender(<Countdown remaining={40} duration={40} resetKey="draw" running/>);
    act(() => vi.advanceTimersByTime(2_000));
    expect(screen.getByRole("timer")).toHaveAccessibleName("35 seconds remaining");
  });
  it("keeps a pending decryption paused", () => {
    vi.useFakeTimers(); render(<Countdown remaining={15} duration={15} resetKey="pending" paused/>);
    act(() => vi.advanceTimersByTime(60_000));
    expect(screen.getByRole("timer")).toHaveAccessibleName("Clock paused");
  });
  it("derives live remaining seconds from an external absolute deadline", () => {
    expect(secondsRemaining(12_000, 9_100)).toBe(3);
    expect(secondsRemaining(12_000, 13_000)).toBe(0);
  });
});
