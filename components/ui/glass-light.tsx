"use client";
import { useEffect, useRef } from "react";
import { glassSelector } from "@/lib/glass-dom";

/**
 * Rotates a restrained reflection around the rim of a glass surface.
 * The centre stays clear; a single CSSOM update avoids React hydration changes.
 */
export function GlassLight() {
  const styles = useRef<HTMLStyleElement>(null);
  useEffect(() => {
    if (window.matchMedia("(pointer: coarse)").matches) return;
    const sheet = styles.current?.sheet;
    if (!sheet) return;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)"),
      transparency = window.matchMedia("(prefers-reduced-transparency: reduce)");
    let frame = 0;
    let active: HTMLElement | null = null;
    let x = 0;
    let y = 0;

    const reset = () => {
      active = null;
      while (sheet.cssRules.length) sheet.deleteRule(0);
    };
    const disabled = () =>
      document.documentElement.dataset.quality === "low" ||
      document.documentElement.dataset.motion === "reduced" ||
      document.documentElement.dataset.appearance === "reduced" ||
      motion.matches ||
      transparency.matches;
    const paint = () => {
      frame = 0;
      if (!active?.isConnected || disabled()) {
        reset();
        return;
      }
      const selector = glassSelector(active);
      if (!selector) return;
      const rect = active.getBoundingClientRect();
      const angle = Math.atan2(y - rect.top - rect.height / 2, x - rect.left - rect.width / 2) * 180 / Math.PI + 90;
      while (sheet.cssRules.length) sheet.deleteRule(0);
      sheet.insertRule(`${selector} {
        --glass-light-angle: ${angle.toFixed(1)}deg;
      }`);
    };

    const move = (event: PointerEvent) => {
      if (disabled()) {
        reset();
        return;
      }
      const target = event.target as Element | null;
      const surface = target?.closest<HTMLElement>("[data-glass]") ?? null;
      if (!surface) {
        reset();
        return;
      }
      active = surface;
      x = event.clientX;
      y = event.clientY;
      if (!frame) frame = window.requestAnimationFrame(paint);
    };

    window.addEventListener("pointermove", move, { passive: true });
    window.addEventListener("blur", reset);
    document.documentElement.addEventListener("pointerleave", reset);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("blur", reset);
      document.documentElement.removeEventListener("pointerleave", reset);
      if (frame) window.cancelAnimationFrame(frame);
      reset();
    };
  }, []);

  return <style ref={styles} data-glass-light="" />;
}
