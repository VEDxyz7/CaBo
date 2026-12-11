"use client";

import { useEffect, useRef, type ReactNode } from "react";

/** Progressive enhancement: server-rendered content is always readable.
 * Only off-screen editorial sections are staged, never gameplay controls. */
export function LandingMotion({ children }: { children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = root.current;
    if (!element || typeof IntersectionObserver === "undefined" || !window.matchMedia) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sections = [...element.querySelectorAll<HTMLElement>("[data-reveal]")];
    const showAll = () => sections.forEach(section => section.removeAttribute("data-staged"));
    const observer = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        if (entry.isIntersecting) { entry.target.removeAttribute("data-staged"); observer.unobserve(entry.target); }
      });
    }, { rootMargin: "0px 0px -30px 0px", threshold: 0.08 });
    const stage = () => {
      observer.disconnect(); showAll();
      if (reduced.matches) return;
      sections.forEach(section => {
        if (section.getBoundingClientRect().top > window.innerHeight) section.setAttribute("data-staged", "");
        observer.observe(section);
      });
    };
    stage(); reduced.addEventListener("change", stage);
    const onFocus = (event: FocusEvent) => {
      if (event.target instanceof Element) event.target.closest("[data-staged]")?.removeAttribute("data-staged");
    };
    element.addEventListener("focusin", onFocus);
    return () => { observer.disconnect(); reduced.removeEventListener("change", stage); element.removeEventListener("focusin", onFocus); showAll(); };
  }, []);
  return <div ref={root} className="landing-page" id="top">{children}</div>;
}
