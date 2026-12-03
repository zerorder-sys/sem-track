"use client";
import { useLayoutEffect } from "react";
import { applyPrefs, readPrefs } from "@/lib/glass-prefs";

/**
 * Applies the stored appearance to <html> before paint. An inline boot script
 * would avoid the flash on hard loads, but this app serves a nonce-based CSP
 * that blocks inline scripts, so the layout effect is the supported route.
 */
export function AppearanceSync() {
  useLayoutEffect(() => {
    applyPrefs(readPrefs());
  }, []);

  return null;
}
