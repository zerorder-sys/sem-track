"use client";
import { useEffect } from "react";
import { buildLensMap } from "@/lib/liquid-glass";

// Refraction target. Tables are excluded on purpose: their rows repaint on hover
// and scroll, and a displacement-filtered backdrop can drop a frame there.
const SELECTOR = ".panel, .stat, .login-card, .dialog-content, .mini-banner";
const SVG_NS = "http://www.w3.org/2000/svg";

type Pane = { key: string };
type Shared = { filter: SVGFilterElement; refs: number };

/** Chromium is the only engine that runs an SVG filter inside backdrop-filter. */
function supportsLens() {
  return typeof CSS !== "undefined" && CSS.supports("-webkit-app-region", "inherit");
}

function createFilter(id: string, href: string, scale: number) {
  const filter = document.createElementNS(SVG_NS, "filter");
  filter.setAttribute("id", id);
  filter.setAttribute("x", "0");
  filter.setAttribute("y", "0");
  filter.setAttribute("width", "100%");
  filter.setAttribute("height", "100%");
  filter.setAttribute("color-interpolation-filters", "sRGB");
  const map = document.createElementNS(SVG_NS, "feImage");
  map.setAttribute("href", href);
  map.setAttribute("x", "0");
  map.setAttribute("y", "0");
  map.setAttribute("width", "100%");
  map.setAttribute("height", "100%");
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
  useEffect(() => {
    if (!supportsLens()) return;
    if (window.matchMedia("(prefers-reduced-transparency: reduce)").matches) return;
    const root = document.documentElement;

    const host = document.createElementNS(SVG_NS, "svg");
    host.setAttribute("aria-hidden", "true");
    host.setAttribute("width", "0");
    host.setAttribute("height", "0");
    host.style.cssText = "position:absolute;width:0;height:0;overflow:hidden;pointer-events:none";
    const defs = document.createElementNS(SVG_NS, "defs");
    host.append(defs);
    document.body.append(host);

    const panes = new Map<HTMLElement, Pane>();
    const shared = new Map<string, Shared>();
    const observed = new WeakSet<HTMLElement>();
    const timers = new WeakMap<HTMLElement, number>();
    let sequence = 0;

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
      pane.style.removeProperty("backdrop-filter");
      pane.style.removeProperty("-webkit-backdrop-filter");
    };

    const attach = (pane: HTMLElement) => {
      if (root.dataset.quality !== "high") {
        detach(pane);
        return;
      }
      const width = pane.clientWidth;
      const height = pane.clientHeight;
      if (width < 56 || height < 56) {
        detach(pane);
        return;
      }
      const radius = parseFloat(getComputedStyle(pane).borderTopLeftRadius) || 0;
      // Keep the bezel proportional to the pane, with sane bounds at both ends.
      const bezel = Math.max(8, Math.min(30, Math.min(width, height) * 0.14));
      const key = `${width}x${height}x${Math.round(radius)}x${Math.round(bezel)}`;
      const current = panes.get(pane);
      if (current?.key === key) return;

      let entry = shared.get(key);
      if (!entry) {
        const lens = buildLensMap({ width, height, radius, bezel, thickness: bezel * 1.2 });
        if (!lens) return;
        const filter = createFilter(`lg-lens-${(sequence += 1)}`, lens.href, lens.scale);
        defs.append(filter);
        entry = { filter, refs: 0 };
        shared.set(key, entry);
      }
      if (current) release(current.key);
      entry.refs += 1;
      const base = getComputedStyle(pane)
        .backdropFilter.replace(/url\([^)]*\)/g, "")
        .replace(/\s+/g, " ")
        .trim();
      const value = `${base && base !== "none" ? base : "blur(8px) saturate(180%)"} url("#${entry.filter.id}")`;
      pane.style.setProperty("backdrop-filter", value);
      pane.style.setProperty("-webkit-backdrop-filter", value);
      panes.set(pane, { key });
    };

    const resize = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const pane = entry.target as HTMLElement;
        window.clearTimeout(timers.get(pane));
        timers.set(
          pane,
          window.setTimeout(() => attach(pane), 180),
        );
      }
    });

    const scan = () => {
      // Route changes replace whole panes; drop the stale ones so their filter
      // references and observer entries do not accumulate over a session.
      panes.forEach((_, pane) => {
        if (pane.isConnected) return;
        resize.unobserve(pane);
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
    const quality = new MutationObserver(() => panes.forEach((_, pane) => attach(pane)));
    quality.observe(root, { attributes: true, attributeFilter: ["data-quality"] });

    // Wait until the document has loaded: hydration is finished by then, so React
    // never compares an inline style it did not render itself.
    let first = 0;
    const start = () => {
      first = window.requestAnimationFrame(scan);
    };
    if (document.readyState === "complete") start();
    else window.addEventListener("load", start, { once: true });

    return () => {
      mutation.disconnect();
      quality.disconnect();
      resize.disconnect();
      if (frame) window.cancelAnimationFrame(frame);
      window.cancelAnimationFrame(first);
      window.removeEventListener("load", start);
      panes.forEach((_, pane) => {
        pane.style.removeProperty("backdrop-filter");
        pane.style.removeProperty("-webkit-backdrop-filter");
      });
      panes.clear();
      shared.forEach((entry) => entry.filter.remove());
      shared.clear();
      host.remove();
    };
  }, []);

  return null;
}
