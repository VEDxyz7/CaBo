"use client";

import { useEffect, useRef } from "react";
import { PlayingCard } from "../game/playing-card";

/** Decorative illustration. No game state, sampling, canvas or render loop. */
export function CardScene() {
  const scene = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = scene.current;
    if (!node || !window.matchMedia) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const fine = window.matchMedia("(hover: hover) and (pointer: fine)");
    let frame = 0; let visible = true;
    const reset = () => { node.style.setProperty("--look-x", "0deg"); node.style.setProperty("--look-y", "0deg"); };
    const sync = () => {
      node.dataset.running = String(visible && !document.hidden && !reduced.matches);
      if (!visible || reduced.matches || document.hidden) { cancelAnimationFrame(frame); reset(); }
    };
    const move = (event: PointerEvent) => {
      if (!fine.matches || reduced.matches || document.hidden || !visible) return;
      const bounds = node.getBoundingClientRect();
      const x = Math.max(-1, Math.min(1, (event.clientX - bounds.left) / bounds.width * 2 - 1));
      const y = Math.max(-1, Math.min(1, (event.clientY - bounds.top) / bounds.height * 2 - 1));
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        node.style.setProperty("--look-x", `${x * 5}deg`); node.style.setProperty("--look-y", `${y * -4}deg`);
      });
    };
    const leave = () => { cancelAnimationFrame(frame); reset(); };
    const observer = typeof IntersectionObserver === "undefined" ? null : new IntersectionObserver(entries => {
      visible = entries[0]?.isIntersecting ?? true; sync();
    });
    observer?.observe(node); sync();
    node.addEventListener("pointermove", move, { passive: true }); node.addEventListener("pointerleave", leave);
    document.addEventListener("visibilitychange", sync); reduced.addEventListener("change", sync);
    return () => {
      cancelAnimationFrame(frame); observer?.disconnect(); node.removeEventListener("pointermove", move); node.removeEventListener("pointerleave", leave);
      document.removeEventListener("visibilitychange", sync); reduced.removeEventListener("change", sync);
    };
  }, []);
  return <div className="card-scene" ref={scene} aria-hidden="true">
    <div className="scene-halo"/><div className="scene-orbit orbit-one"/><div className="scene-orbit orbit-two"/>
    <div className="scene-wordmark">CABO</div>
    <div className="scene-particles">{Array.from({ length: 10 }, (_, i) => <i key={i}/>)}</div>
    <div className="scene-pivot"><div className="scene-float">
      <div className="scene-plinth"><span>MEMORY IS EVERYTHING</span></div>
      <div className="scene-card scene-card-one"><PlayingCard card={{ visibility: "hidden" }} size="large"/></div>
      <div className="scene-card scene-card-two"><PlayingCard card={{ visibility: "public", identity: { rank: "7", suit: "spades" } }} size="large"/></div>
      <div className="scene-card scene-card-three"><PlayingCard card={{ visibility: "hidden" }} size="large"/></div>
      <div className="scene-card scene-card-four"><PlayingCard card={{ visibility: "public", identity: { rank: "K", suit: "hearts" } }} size="large"/></div>
    </div></div>
    <div className="scene-caption"><span className="scene-caption-line"/><span>Four cards. Two known.<br/><strong>The rest is memory.</strong></span><span className="scene-caption-number">04 / 02</span></div>
  </div>;
}
