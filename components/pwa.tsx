"use client";
import { useEffect } from "react";
import { GlassToast } from "@/components/ui/glass";
export function Providers() {
  useEffect(() => {
    try {
      document.documentElement.dataset.theme = localStorage.getItem("theme") ?? "dark";
    } catch {}
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production")
      navigator.serviceWorker.register("/sw.js").catch(() => {});
  }, []);
  return <GlassToast />;
}
