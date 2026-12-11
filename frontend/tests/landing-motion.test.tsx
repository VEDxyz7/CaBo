import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LandingMotion } from "@/components/landing/landing-motion";
import { CardScene } from "@/components/landing/card-scene";

function browserMotion(reduced = false) {
  const changes = new Set<() => void>();
  const preference = { matches: reduced, addEventListener: vi.fn((_type: string, callback: () => void) => changes.add(callback)), removeEventListener: vi.fn((_type: string, callback: () => void) => changes.delete(callback)) };
  vi.stubGlobal("matchMedia", vi.fn((query: string) => query.includes("reduced-motion") ? preference : { matches: true }));
  const instances: { callback: IntersectionObserverCallback; observe: ReturnType<typeof vi.fn>; unobserve: ReturnType<typeof vi.fn>; disconnect: ReturnType<typeof vi.fn> }[] = [];
  vi.stubGlobal("IntersectionObserver", class {
    observe = vi.fn(); unobserve = vi.fn(); disconnect = vi.fn();
    constructor(callback: IntersectionObserverCallback) { instances.push({ callback, observe: this.observe, unobserve: this.unobserve, disconnect: this.disconnect }); }
  });
  return { preference, changes, instances };
}
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe("landing motion accessibility and lifecycle", () => {
  it("keeps the page readable without observer or motion APIs", () => {
    vi.stubGlobal("IntersectionObserver", undefined); vi.stubGlobal("matchMedia", undefined);
    render(<LandingMotion><section data-reveal><h2>Always readable</h2><a href="/play">Play</a></section></LandingMotion>);
    expect(screen.getByRole("heading", { name: "Always readable" }).closest("section")).not.toHaveAttribute("data-staged");
    expect(screen.getByRole("link", { name: "Play" })).toHaveAttribute("href", "/play");
  });
  it("reveals off-screen content for intersection or keyboard focus and releases its observer/listeners", () => {
    const { instances, changes } = browserMotion();
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ top: 2000, bottom: 2100, left: 0, right: 100, width: 100, height: 100, x: 0, y: 2000, toJSON: () => ({}) });
    const rendered = render(<LandingMotion><section data-reveal><button>Explore</button></section><section data-reveal>Second chapter</section></LandingMotion>);
    const first = screen.getByRole("button", { name: "Explore" }).closest("section")!;
    expect(first).toHaveAttribute("data-staged"); fireEvent.focus(screen.getByRole("button", { name: "Explore" })); expect(first).not.toHaveAttribute("data-staged");
    const second = screen.getByText("Second chapter"); expect(second).toHaveAttribute("data-staged");
    instances[0].callback([{ target: second, isIntersecting: true } as unknown as IntersectionObserverEntry], {} as IntersectionObserver);
    expect(second).not.toHaveAttribute("data-staged"); expect(instances[0].unobserve).toHaveBeenCalledWith(second);
    rendered.unmount(); expect(instances[0].disconnect).toHaveBeenCalled(); expect(changes.size).toBe(0);
  });
  it("honors reduced motion immediately and when the preference changes", () => {
    const { preference, changes } = browserMotion(true);
    const rendered = render(<LandingMotion><section data-reveal>Still content</section></LandingMotion>);
    expect(screen.getByText("Still content")).not.toHaveAttribute("data-staged");
    preference.matches = false; for (const change of changes) change();
    preference.matches = true; for (const change of changes) change();
    expect(screen.getByText("Still content")).not.toHaveAttribute("data-staged"); rendered.unmount(); expect(changes.size).toBe(0);
  });
  it("uses event-driven parallax, suspends off-screen/reduced/hidden animation and cancels work on teardown", () => {
    const { instances, preference, changes } = browserMotion();
    let callback: FrameRequestCallback | null = null;
    const raf = vi.fn((next: FrameRequestCallback) => { callback = next; return 7; });
    const cancel = vi.fn(); vi.stubGlobal("requestAnimationFrame", raf); vi.stubGlobal("cancelAnimationFrame", cancel);
    const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(false);
    const rendered = render(<CardScene/>); const node = rendered.container.querySelector<HTMLElement>(".card-scene")!;
    vi.spyOn(node, "getBoundingClientRect").mockReturnValue({ top: 0, left: 0, width: 100, height: 100 } as DOMRect);
    expect(node).toHaveAttribute("aria-hidden", "true"); expect(node).toHaveAttribute("data-running", "true"); expect(raf).not.toHaveBeenCalled();
    fireEvent(node, new MouseEvent("pointermove", { clientX: 75, clientY: 50 })); expect(raf).toHaveBeenCalledTimes(1);
    if (callback) (callback as FrameRequestCallback)(0);
    expect(node.style.getPropertyValue("--look-x")).toBe("2.5deg"); expect(raf).toHaveBeenCalledTimes(1);
    instances[0].callback([{ target: node, isIntersecting: false } as unknown as IntersectionObserverEntry], {} as IntersectionObserver);
    expect(node).toHaveAttribute("data-running", "false"); expect(cancel).toHaveBeenCalledWith(7);
    instances[0].callback([{ target: node, isIntersecting: true } as unknown as IntersectionObserverEntry], {} as IntersectionObserver);
    hidden.mockReturnValue(true); fireEvent(document, new Event("visibilitychange")); expect(node).toHaveAttribute("data-running", "false");
    hidden.mockReturnValue(false); preference.matches = true; for (const change of changes) change();
    fireEvent(node, new MouseEvent("pointermove", { clientX: 90, clientY: 90 })); expect(raf).toHaveBeenCalledTimes(1); expect(node.style.getPropertyValue("--look-x")).toBe("0deg");
    rendered.unmount(); expect(instances[0].disconnect).toHaveBeenCalled(); expect(changes.size).toBe(0);
  });
});
