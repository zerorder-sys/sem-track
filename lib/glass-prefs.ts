export type Quality = "high" | "balanced" | "low";
export type Theme = "dark" | "light";
export type WallpaperId =
  | "azure"
  | "aurora"
  | "midnight"
  | "ocean"
  | "silver"
  | "space"
  | "minimal"
  | "custom";

export interface Prefs {
  theme: Theme;
  quality: Quality;
  reduce: boolean;
  motion: boolean;
  wallpaper: WallpaperId;
  /** 0.6 – 1.3, applied to the environment layer only. */
  wallBrightness: number;
  /** 0 – 24 px, kept low so the glass panes keep their own diffusion. */
  wallBlur: number;
  /** Data URL of a wallpaper the user uploaded, already re-encoded as WebP. */
  wallCustom: string | null;
}

export const PREFS_KEY = "glass-prefs";
export const PREFS_EVENT = "glass:prefs";
export const DEFAULT_WALLPAPER: WallpaperId = "azure";

export const WALLPAPERS: { id: Exclude<WallpaperId, "custom">; name: string }[] = [
  { id: "azure", name: "Azure Flow" },
  { id: "aurora", name: "Aurora Ribbons" },
  { id: "midnight", name: "Midnight Aurora" },
  { id: "ocean", name: "Ocean Glass" },
  { id: "silver", name: "Abstract Silver" },
  { id: "space", name: "Deep Space" },
  { id: "minimal", name: "Minimal Gradient" },
];

function qualityDefault(): Quality {
  return typeof navigator !== "undefined" && navigator.hardwareConcurrency >= 8 ? "high" : "balanced";
}

function clamp(value: unknown, min: number, max: number, fallback: number) {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.min(max, Math.max(min, value))
    : fallback;
}

function reduceDefault() {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-transparency: reduce)").matches;
}

function motionDefault() {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function defaultPrefs(): Prefs {
  return {
    theme: "dark",
    quality: qualityDefault(),
    reduce: reduceDefault(),
    motion: motionDefault(),
    wallpaper: DEFAULT_WALLPAPER,
    wallBrightness: 1,
    wallBlur: 0,
    wallCustom: null,
  };
}

export function readPrefs(): Prefs {
  const fallback = defaultPrefs();
  try {
    const raw = JSON.parse(localStorage.getItem(PREFS_KEY) ?? "{}") as Partial<Prefs>;
    const ids = [...WALLPAPERS.map((w) => w.id), "custom"];
    return {
      theme: raw.theme === "light" ? "light" : "dark",
      quality: raw.quality === "high" || raw.quality === "balanced" || raw.quality === "low" ? raw.quality : fallback.quality,
      reduce: typeof raw.reduce === "boolean" ? raw.reduce : fallback.reduce,
      motion: typeof raw.motion === "boolean" ? raw.motion : fallback.motion,
      wallpaper: ids.includes(raw.wallpaper as string) ? (raw.wallpaper as WallpaperId) : DEFAULT_WALLPAPER,
      wallBrightness: clamp(raw.wallBrightness, 0.6, 1.3, 1),
      wallBlur: clamp(raw.wallBlur, 0, 24, 0),
      wallCustom: typeof raw.wallCustom === "string" && raw.wallCustom.startsWith("data:image/") ? raw.wallCustom : null,
    };
  } catch {
    return fallback;
  }
}

/**
 * Applies a preference set to the document, stores it and notifies the
 * environment layer. Returns false when the browser refused to persist it
 * (private mode, or a wallpaper larger than the storage quota).
 */
export function applyPrefs(prefs: Prefs, persist = true): boolean {
  if (typeof window === "undefined") return false;
  const root = document.documentElement;
  root.dataset.theme = prefs.theme;
  root.dataset.quality = prefs.quality;
  if (prefs.reduce) root.dataset.appearance = "reduced";
  else delete root.dataset.appearance;
  if (prefs.motion) root.dataset.motion = "reduced";
  else delete root.dataset.motion;

  let stored = true;
  if (persist) {
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
      localStorage.setItem("theme", prefs.theme);
    } catch {
      stored = false;
    }
  }
  window.dispatchEvent(new CustomEvent<Prefs>(PREFS_EVENT, { detail: prefs }));
  return stored;
}
