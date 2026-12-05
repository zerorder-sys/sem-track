"use client";
import { useLayoutEffect, useRef } from "react";
import { DEFAULT_WALLPAPER, PREFS_EVENT, readPrefs, type Prefs } from "@/lib/glass-prefs";

/**
 * The environment layer: one fixed, full-viewport surface behind the whole app.
 * It stays flat and unblurred by default — the glass panes above it do their own
 * diffusion and refraction, so anything more here would fight the material.
 */
export function Wallpaper() {
  const layer = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const node = layer.current;
    if (!node) return;

    const paint = (prefs: Prefs) => {
      const id = prefs.wallpaper === "custom" && !prefs.wallCustom ? DEFAULT_WALLPAPER : prefs.wallpaper;
      node.dataset.wallpaper = id;
      node.style.setProperty("--wall-brightness", String(prefs.wallBrightness));
      node.style.setProperty("--wall-blur", `${prefs.wallBlur}px`);
      if (prefs.wallCustom) node.style.setProperty("--wall-image", `url("${prefs.wallCustom}")`);
      else node.style.removeProperty("--wall-image");
    };

    // The layer paints before the first frame, so a stored wallpaper never flashes.
    paint(readPrefs());

    const fromPanel = (event: Event) =>
      paint((event as CustomEvent<Prefs>).detail ?? readPrefs());
    const fromOtherTab = () => paint(readPrefs());
    window.addEventListener(PREFS_EVENT, fromPanel);
    window.addEventListener("storage", fromOtherTab);
    return () => {
      window.removeEventListener(PREFS_EVENT, fromPanel);
      window.removeEventListener("storage", fromOtherTab);
    };
  }, []);

  return <div ref={layer} className="wallpaper wall-surface" data-wallpaper={DEFAULT_WALLPAPER} aria-hidden="true" />;
}
