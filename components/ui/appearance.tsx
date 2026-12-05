"use client";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Plus, SlidersHorizontal, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { GlassSwitch } from "./glass";
import {
  DEFAULT_WALLPAPER,
  WALLPAPERS,
  applyPrefs,
  defaultPrefs,
  readPrefs,
  type Prefs,
  type Quality,
  type WallpaperId,
} from "@/lib/glass-prefs";

const QUALITIES: { id: Quality; label: string }[] = [
  { id: "high", label: "High" },
  { id: "balanced", label: "Balanced" },
  { id: "low", label: "Low" },
];

const MAX_UPLOAD = 2_600_000;

/** Re-encodes an uploaded picture as a WebP data URL, capped at 1800px. */
async function encode(file: File): Promise<string> {
  const image = await createImageBitmap(file);
  const scale = Math.min(1, 1800 / Math.max(image.width, image.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas unavailable");
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  let data = canvas.toDataURL("image/webp", 0.82);
  if (!data.startsWith("data:image/webp")) data = canvas.toDataURL("image/jpeg", 0.85);
  if (data.length > MAX_UPLOAD) data = canvas.toDataURL("image/webp", 0.62);
  return data;
}

/** Floating glass settings: theme, render quality, transparency, motion and background. */
export function Appearance() {
  const [prefs, setPrefs] = useState<Prefs>(() => (typeof window === "undefined" ? defaultPrefs() : readPrefs()));
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const latest = useRef(prefs);

  // Dragging a slider repaints the environment, but only writes storage when the
  // gesture ends — a custom wallpaper makes each write a few hundred kilobytes.
  const update = (patch: Partial<Prefs>, persist = true) =>
    setPrefs((current) => {
      const next = { ...current, ...patch };
      if (!applyPrefs(next, persist)) toast.error("This wallpaper is too large to keep after reload");
      return next;
    });
  const commit = () => applyPrefs(latest.current);

  useEffect(() => {
    latest.current = prefs;
  }, [prefs]);

  const custom = prefs.wallCustom;
  const active: WallpaperId = prefs.wallpaper === "custom" && !custom ? DEFAULT_WALLPAPER : prefs.wallpaper;
  const image = { "--wall-image": custom ? `url("${custom}")` : "none" } as CSSProperties;

  async function upload(picked: File | undefined) {
    if (!picked) return;
    if (!picked.type.startsWith("image/")) {
      toast.error("Choose an image file");
      return;
    }
    setBusy(true);
    try {
      const data = await encode(picked);
      update({ wallpaper: "custom", wallCustom: data });
      toast.success("Wallpaper updated");
    } catch {
      toast.error("That image could not be prepared");
    } finally {
      setBusy(false);
      if (file.current) file.current.value = "";
    }
  }

  useEffect(() => {
    if (!open) return;
    const dismiss = (event: PointerEvent) => {
      const target = event.target as Node;
      if (panel.current?.contains(target) || button.current?.contains(target)) return;
      setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("keydown", escape);
      applyPrefs(latest.current);
    };
  }, [open]);

  return (
    <div className="appearance">
      <button
        ref={button}
        className="icon-btn glass-clear"
        data-glass="press"
        aria-label="Appearance settings"
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen(!open)}
      >
        <SlidersHorizontal size={17} />
      </button>
      {open && (
        <div
          ref={panel}
          role="dialog"
          aria-label="Appearance"
          className="glass-floating glass-frosted appearance-panel"
          data-glass
        >
          <div className="appearance-head">
            <strong>Appearance</strong>
            <button className="icon-btn glass-clear" aria-label="Close" onClick={() => setOpen(false)}>
              <X size={15} />
            </button>
          </div>
          <div className="appearance-group" role="group" aria-label="Theme">
            <span className="appearance-label">Theme</span>
            <div className="appearance-segment">
              {(["dark", "light"] as const).map((theme) => (
                <button
                  key={theme}
                  type="button"
                  aria-pressed={prefs.theme === theme}
                  onClick={() => update({ theme })}
                >
                  {theme === "dark" ? "Dark" : "Light"}
                </button>
              ))}
            </div>
          </div>
          <div className="appearance-group" role="group" aria-label="Graphics quality">
            <span className="appearance-label">Graphics</span>
            <div className="appearance-segment">
              {QUALITIES.map(({ id, label }) => (
                <button key={id} type="button" aria-pressed={prefs.quality === id} onClick={() => update({ quality: id })}>
                  {label}
                </button>
              ))}
            </div>
          </div>
          <GlassSwitch
            label="Reduce transparency"
            hint="Solid panes instead of glass"
            checked={prefs.reduce}
            onChange={(reduce) => update({ reduce })}
          />
          <GlassSwitch
            label="Reduce motion"
            hint="Disable transitions and lifts"
            checked={prefs.motion}
            onChange={(motion) => update({ motion })}
          />

          <div className="appearance-divider" role="separator" />

          <div className="appearance-group" role="group" aria-label="Background">
            <span className="appearance-label">Background</span>
            <div className="wall-options">
              {WALLPAPERS.map((paper) => (
                <button
                  key={paper.id}
                  type="button"
                  className="wall-option"
                  aria-pressed={active === paper.id}
                  aria-label={`${paper.name} wallpaper`}
                  title={paper.name}
                  onClick={() => update({ wallpaper: paper.id })}
                >
                  <span className="wall-swatch wall-surface" data-wallpaper={paper.id} />
                  <span className="wall-name">{paper.name}</span>
                </button>
              ))}
              <button
                type="button"
                className="wall-option"
                aria-pressed={active === "custom"}
                aria-label={custom ? "Uploaded wallpaper" : "Upload wallpaper"}
                title={custom ? "Uploaded wallpaper" : "Upload wallpaper"}
                onClick={() => (custom ? update({ wallpaper: "custom" }) : file.current?.click())}
              >
                {custom ? (
                  <span className="wall-swatch wall-surface" data-wallpaper="custom" style={image} />
                ) : (
                  <span className="wall-swatch wall-swatch-empty">
                    <Plus size={14} />
                  </span>
                )}
                <span className="wall-name">{custom ? "Uploaded" : "Upload"}</span>
              </button>
            </div>
            <div className="wall-upload-row">
              <button
                type="button"
                className="btn-secondary wall-upload"
                disabled={busy}
                onClick={() => file.current?.click()}
              >
                {busy ? "Preparing…" : custom ? "Replace image" : "Upload image"}
              </button>
              {custom && (
                <button
                  type="button"
                  className="icon-btn glass-clear"
                  aria-label="Remove uploaded wallpaper"
                  title="Remove uploaded wallpaper"
                  onClick={() => update({ wallCustom: null, wallpaper: DEFAULT_WALLPAPER })}
                >
                  <Trash2 size={14} />
                </button>
              )}
              <input
                ref={file}
                type="file"
                accept="image/*"
                className="sr-only"
                aria-label="Upload wallpaper image"
                onChange={(event) => void upload(event.target.files?.[0])}
              />
            </div>
            <p className="wall-hint">Images are resized to 1800px and saved as WebP on this device.</p>
          </div>

          <label className="wall-slider">
            <span>
              Brightness
              <output>{Math.round(prefs.wallBrightness * 100)}%</output>
            </span>
            <input
              type="range"
              min={0.6}
              max={1.3}
              step={0.05}
              value={prefs.wallBrightness}
              onChange={(event) => update({ wallBrightness: Number(event.target.value) }, false)}
              onPointerUp={commit}
              onKeyUp={commit}
              onBlur={commit}
            />
          </label>
          <label className="wall-slider">
            <span>
              Background blur
              <output>{prefs.wallBlur}px</output>
            </span>
            <input
              type="range"
              min={0}
              max={24}
              step={1}
              value={prefs.wallBlur}
              onChange={(event) => update({ wallBlur: Number(event.target.value) }, false)}
              onPointerUp={commit}
              onKeyUp={commit}
              onBlur={commit}
            />
          </label>

          <div
            className="wall-preview wall-surface"
            data-wallpaper={active}
            style={{ ...image, "--wall-brightness": prefs.wallBrightness, "--wall-blur": `${prefs.wallBlur}px` } as CSSProperties}
            aria-hidden="true"
          />
        </div>
      )}
    </div>
  );
}
