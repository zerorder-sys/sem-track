"use client";
import { type CSSProperties, type ComponentPropsWithoutRef, type ReactNode } from "react";
import { ChevronDown, Search } from "lucide-react";
import { Toaster } from "sonner";
import { cn } from "@/lib/utils";
import { Modal } from "./dialog";

/** The four Liquid Glass materials. Each sets its own blur, tint and edge. */
export type GlassMaterial = "clear" | "regular" | "frosted" | "solid";

type SurfaceProps = {
  material?: GlassMaterial;
  /** Corner radius in px, or any CSS length. Defaults to the material's token. */
  radius?: number | string;
  /** Adds hover lift, or `press` for a tactile squeeze on click. */
  interactive?: boolean | "press";
  className?: string;
  style?: CSSProperties;
  children?: ReactNode;
};

function radiusStyle(radius?: number | string): CSSProperties {
  if (radius === undefined) return {};
  return { "--glass-radius": typeof radius === "number" ? `${radius}px` : radius } as CSSProperties;
}

function glassData(interactive: SurfaceProps["interactive"]) {
  if (!interactive) return undefined;
  return interactive === "press" ? "press" : "interactive";
}

export function LiquidGlass({
  material = "regular",
  radius,
  interactive,
  className,
  style,
  children,
  ...rest
}: SurfaceProps & Omit<ComponentPropsWithoutRef<"div">, keyof SurfaceProps>) {
  return (
    <div
      className={cn("liquid-glass", `glass-${material}`, className)}
      data-glass={glassData(interactive)}
      style={{ ...radiusStyle(radius), ...style }}
      {...rest}
    >
      {children}
    </div>
  );
}

export function GlassCard({
  material = "regular",
  radius,
  interactive,
  className,
  style,
  children,
  ...rest
}: SurfaceProps & Omit<ComponentPropsWithoutRef<"section">, keyof SurfaceProps>) {
  return (
    <section
      className={cn("panel", `glass-${material}`, className)}
      data-glass={glassData(interactive)}
      style={{ ...radiusStyle(radius), ...style }}
      {...rest}
    >
      {children}
    </section>
  );
}

export function GlassButton({
  variant = "secondary",
  material = "clear",
  size = "md",
  className,
  children,
  ...rest
}: SurfaceProps & {
  variant?: "primary" | "secondary" | "ghost" | "danger";
  size?: "sm" | "md";
} & Omit<ComponentPropsWithoutRef<"button">, keyof SurfaceProps>) {
  return (
    <button
      type="button"
      className={cn(
        "btn",
        variant === "primary" && "btn-primary",
        variant === "secondary" && "btn-secondary",
        variant === "ghost" && "btn-ghost",
        variant === "danger" && "btn-danger",
        size === "sm" && "glass-sm",
        `glass-${material}`,
        className,
      )}
      data-glass={glassData("press")}
      {...rest}
    >
      {children}
    </button>
  );
}

export function GlassInput({
  label,
  hint,
  error,
  material = "frosted",
  className,
  ...rest
}: { label: string; hint?: string; error?: string; material?: GlassMaterial } & Omit<
  ComponentPropsWithoutRef<"input">,
  "size"
>) {
  return (
    <label className={cn(`glass-${material}`, className)}>
      {label}
      <input {...rest} aria-invalid={error ? true : undefined} />
      {error ? <small className="error">{error}</small> : hint ? <small>{hint}</small> : null}
    </label>
  );
}

export function GlassSearch({
  label = "Search",
  className,
  ...rest
}: { label?: string } & Omit<ComponentPropsWithoutRef<"input">, "type">) {
  return (
    <label className={cn("search glass-search", className)}>
      {label}
      <span className="glass-search-field">
        <Search size={15} aria-hidden="true" />
        <input type="search" {...rest} />
      </span>
    </label>
  );
}

export function GlassSelect({
  label,
  options,
  material = "frosted",
  className,
  ...rest
}: {
  label: string;
  options: readonly { value: string; label: string }[];
  material?: GlassMaterial;
} & Omit<ComponentPropsWithoutRef<"select">, "children">) {
  return (
    <label className={cn(`glass-${material}`, className)}>
      {label}
      <span className="glass-select">
        <select {...rest}>
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <ChevronDown size={15} aria-hidden="true" />
      </span>
    </label>
  );
}

export function GlassBadge({
  tone = "",
  material = "clear",
  className,
  children,
}: {
  tone?: "good" | "warn" | "blue" | "cyan" | "";
  material?: GlassMaterial;
  className?: string;
  children: ReactNode;
}) {
  return <span className={cn("badge", tone, `glass-${material}`, className)}>{children}</span>;
}

export function GlassTabs({
  label,
  items,
  value,
  onChange,
  material = "frosted",
  className,
}: {
  label: string;
  items: readonly { value: string; label: string }[];
  value: string;
  onChange: (value: string) => void;
  material?: GlassMaterial;
  className?: string;
}) {
  return (
    <div role="tablist" aria-label={label} className={cn("tabs", `glass-${material}`, className)}>
      {items.map((item) => (
        <button
          key={item.value}
          type="button"
          role="tab"
          aria-selected={value === item.value}
          onClick={() => onChange(item.value)}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}

export function GlassSwitch({
  label,
  checked,
  onChange,
  hint,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  hint?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      className="glass-switch"
      data-glass="press"
      onClick={() => onChange(!checked)}
    >
      <span className="glass-switch-copy">
        <strong>{label}</strong>
        {hint && <small>{hint}</small>}
      </span>
      <span className={cn("glass-switch-track", checked && "on")} aria-hidden="true">
        <i />
      </span>
    </button>
  );
}

export function GlassProgress({
  label,
  value,
  maximum = 100,
}: {
  label: string;
  value: number;
  maximum?: number;
}) {
  const ratio = Math.max(0, Math.min(1, maximum ? value / maximum : 0));
  return (
    <div className="glass-progress">
      <span>
        {label}
        <strong>{Math.round(ratio * 100)}%</strong>
      </span>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={maximum}
        aria-valuenow={value}
      >
        <i style={{ transform: `scaleX(${ratio})` }} />
      </div>
    </div>
  );
}

export function GlassTable({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn("table-panel glass-solid", className)} data-glass="interactive">
      <div className="table-wrap">{children}</div>
    </div>
  );
}

export function GlassSidebar({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <aside className={cn("sidebar glass-regular", className)} data-glass="press">
      {children}
    </aside>
  );
}

export function GlassNavbar({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <header className={cn("topbar glass-regular", className)} data-glass="press">
      {children}
    </header>
  );
}

export function GlassFloatingMenu({
  className,
  children,
  ...rest
}: { children: ReactNode } & Omit<ComponentPropsWithoutRef<"div">, "children">) {
  return (
    <div className={cn("glass-floating glass-frosted", className)} data-glass {...rest}>
      {children}
    </div>
  );
}

export function GlassDropdown({
  label,
  children,
  className,
}: {
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <details className={cn("glass-dropdown", className)}>
      <summary className="btn btn-secondary">
        {label}
        <ChevronDown size={14} aria-hidden="true" />
      </summary>
      <div className="glass-floating glass-frosted">{children}</div>
    </details>
  );
}

export function GlassTooltip({ text, children }: { text: string; children: ReactNode }) {
  return (
    <span className="glass-tooltip" data-tip={text}>
      {children}
    </span>
  );
}

/** Sonner toaster rendered with the glass material. */
export function GlassToast() {
  return (
    <Toaster
      position="bottom-right"
      closeButton
      richColors
      toastOptions={{ className: "glass-toast glass-frosted" }}
    />
  );
}

export { Modal as GlassModal };
