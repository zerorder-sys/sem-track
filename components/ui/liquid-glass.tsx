"use client";
import { useEffect, useRef } from "react";
import { buildLensMap } from "@/lib/liquid-glass";
import { glassSelector } from "@/lib/glass-dom";

// Refraction target. Tables are excluded on purpose: their rows repaint on hover
// and scroll, and a displacement-filtered backdrop can drop a frame there.
const SELECTOR =
  ".liquid-glass, .panel, .stat, .login-card, .dialog-content, .mini-banner, .glass-floating, .bottom-nav";
const SVG_NS = "http://www.w3.org/2000/svg";

type Pane = { key: string; selector: string };
type Shared = { filter: SVGFilterElement; refs: number };

/** Chromium is the only engine that runs an SVG filter inside backdrop-filter. */
function supportsLens() {
  return typeof CSS !== "undefined" && CSS.supports("-webkit-app-region", "inherit");
}

function createFilter(id: string, href: string, scale: number, width: number, height: number) {
  const filter = document.createElementNS(SVG_NS, "filter");
  filter.setAttribute("id", id);
  filter.setAttribute("filterUnits", "userSpaceOnUse");
  filter.setAttribute("x", "0");
  filter.setAttribute("y", "0");
  filter.setAttribute("width", String(width));
  filter.setAttribute("height", String(height));
  filter.setAttribute("color-interpolation-filters", "sRGB");
  const map = document.createElementNS(SVG_NS, "feImage");
  map.setAttribute("href", href);
  map.setAttribute("x", "0");
  map.setAttribute("y", "0");
  // Backdrop SVG percentages can resolve against the viewport in Chromium.
  // Pixel dimensions keep the displacement map aligned with this pane.
  map.setAttribute("width", String(width));
  map.setAttribute("height", String(height));
  map.setAttribute("preserveAspectRatio", "none");
  map.setAttribute("result", "lens");
  const bend = document.createElementNS(SVG_NS, "feDisplacementMap");
  bend.setAttribute("in", "SourceGraphic");
  bend.setAttribute("in2", "lens");
  bend.setAttribute("scale", String(scale));
  bend.setAttribute("xChannelSelector", "R");
  bend.setAttribute("yChannelSelector", "G");
  filter.append(map, bend);
  return filter;
}

export function LiquidGlass() {
  const styles = useRef<HTMLStyleElement>(null);
  const definitions = useRef<SVGDefsElement>(null);
  useEffect(() => {
    if (!supportsLens()) return;
    const root = document.documentElement;
    const defs = definitions.current,
      sheet = styles.current?.sheet,
      transparency = window.matchMedia("(prefers-reduced-transparency: reduce)");
    if (!defs || !sheet) return;

    const panes = new Map<HTMLElement, Pane>();
    const shared = new Map<string, Shared>();
    const observed = new Set<HTMLElement>();
    const timers = new Map<HTMLElement, number>();
    let sequence = 0;
    let stopped = false;
    let previousRules = "";

    const syncRules = () => {
      const rules = [...panes.values()].map(({ key, selector }) => {
        const id = shared.get(key)!.filter.id;
        const value = `blur(var(--m-blur)) saturate(var(--m-sat)) brightness(var(--m-bright)) url("#${id}")`;
        return `:root[data-quality="high"]:not([data-appearance="reduced"]) ${selector} {
          -webkit-backdrop-filter: ${value}; backdrop-filter: ${value};
        }`;
      });
      const next = rules.join("\n");
      if (next === previousRules) return;
      while (sheet.cssRules.length) sheet.deleteRule(0);
      for (const rule of rules) sheet.insertRule(rule, sheet.cssRules.length);
      previousRules = next;
    };

    const release = (key: string) => {
      const entry = shared.get(key);
      if (!entry) return;
      entry.refs -= 1;
      if (entry.refs <= 0) {
        entry.filter.remove();
        shared.delete(key);
      }
    };

    const detach = (pane: HTMLElement) => {
      const current = panes.get(pane);
      if (!current) return;
      release(current.key);
      panes.delete(pane);
      syncRules();
    };

    const attach = (pane: HTMLElement) => {
      if (stopped || !pane.isConnected) return;
      if (
        root.dataset.quality !== "high" ||
        root.dataset.appearance === "reduced" ||
        transparency.matches
      ) {
        detach(pane);
        return;
      }
      const width = pane.offsetWidth;
      const height = pane.offsetHeight;
      if (width < 56 || height < 56) {
        detach(pane);
        return;
      }
      const radius = parseFloat(getComputedStyle(pane).borderTopLeftRadius) || 0;
      // Keep the bezel proportional to the pane, with sane bounds at both ends.
      const bezel = Math.max(8, Math.min(30, Math.min(width, height) * 0.14));
      const key = `${width}x${height}x${Math.round(radius)}x${Math.round(bezel)}`;
      const selector = glassSelector(pane);
      if (!selector) return;
      const current = panes.get(pane);
      if (current?.key === key) {
        if (current.selector !== selector) {
          current.selector = selector;
          syncRules();
        }
        return;
      }

      let entry = shared.get(key);
      if (!entry) {
        const lens = buildLensMap({ width, height, radius, bezel, thickness: bezel * 1.2 });
        if (!lens) return;
        const filter = createFilter(`lg-lens-${(sequence += 1)}`, lens.href, lens.scale, width, height);
        defs.append(filter);
        entry = { filter, refs: 0 };
        shared.set(key, entry);
      }
      if (current) release(current.key);
      entry.refs += 1;
      panes.set(pane, { key, selector });
      syncRules();
    };

    const resize = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const pane = entry.target as HTMLElement;
        window.clearTimeout(timers.get(pane));
        timers.set(
          pane,
          window.setTimeout(() => {
            timers.delete(pane);
            attach(pane);
          }, 180),
        );
      }
    });

    const scan = () => {
      // Route changes replace whole panes; drop the stale ones so their filter
      // references and observer entries do not accumulate over a session.
      observed.forEach((pane) => {
        if (pane.isConnected) return;
        resize.unobserve(pane);
        observed.delete(pane);
        window.clearTimeout(timers.get(pane));
        timers.delete(pane);
        detach(pane);
      });
      document.querySelectorAll<HTMLElement>(SELECTOR).forEach((pane) => {
        attach(pane);
        if (!observed.has(pane)) {
          observed.add(pane);
          resize.observe(pane);
        }
      });
    };

    // Dialogs mount into a portal after the first paint, so new panes are picked
    // up as they appear rather than only on the initial mount.
    let frame = 0;
    const queue = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        scan();
      });
    };
    const mutation = new MutationObserver(queue);
    mutation.observe(document.body, { childList: true, subtree: true });
    const quality = new MutationObserver(queue);
    quality.observe(root, { attributes: true, attributeFilter: ["data-quality", "data-appearance"] });
    transparency.addEventListener("change", queue);

    // CSSOM rules leave React-owned attributes untouched during streamed hydration.
    queue();

    return () => {
      stopped = true;
      mutation.disconnect();
      quality.disconnect();
      resize.disconnect();
      if (frame) window.cancelAnimationFrame(frame);
      transparency.removeEventListener("change", queue);
      timers.forEach((timer) => window.clearTimeout(timer));
      timers.clear();
      observed.clear();
      while (sheet.cssRules.length) sheet.deleteRule(0);
      panes.clear();
      shared.forEach((entry) => entry.filter.remove());
      shared.clear();
    };
  }, []);

  return (
    <>
      <style ref={styles} data-glass-optics="" />
      <svg
        aria-hidden="true"
        width="0"
        height="0"
        style={{ position: "absolute", width: 0, height: 0, overflow: "hidden", pointerEvents: "none" }}
      >
        <defs ref={definitions} />
      </svg>
    </>
  );
}
