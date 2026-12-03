"use client";
import { useEffect } from "react";

/**
 * Moves the specular highlight toward the pointer on any [data-glass] surface.
 * One delegated listener, one rAF write, no React state: the variables feed the
 * `background` of the glass overlay, so only paint work happens on move.
 */
export function GlassLight() {
  useEffect(() => {
    if (window.matchMedia("(pointer: coarse)").matches) return;
    let frame = 0;
    let active: HTMLElement | null = null;
    let rect = { left: 0, top: 0 };
    let x = 0;
    let y = 0;

    const paint = () => {
      frame = 0;
      active?.style.setProperty("--pointer-x", `${x.toFixed(1)}px`);
      active?.style.setProperty("--pointer-y", `${y.toFixed(1)}px`);
    };

    const move = (event: PointerEvent) => {
      if (document.documentElement.dataset.quality === "low") return;
      const target = event.target as Element | null;
      const surface = target?.closest<HTMLElement>("[data-glass]") ?? null;
      if (!surface) {
        if (active) {
          active.style.removeProperty("--pointer-x");
          active.style.removeProperty("--pointer-y");
          active = null;
        }
        return;
      }
      if (surface !== active) {
        active = surface;
        const box = surface.getBoundingClientRect();
        rect = { left: box.left, top: box.top };
      }
      x = event.clientX - rect.left;
      y = event.clientY - rect.top;
      if (!frame) frame = window.requestAnimationFrame(paint);
    };

    window.addEventListener("pointermove", move, { passive: true });
    return () => {
      window.removeEventListener("pointermove", move);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);

  return null;
}
