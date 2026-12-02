"use client";
import { signOut } from "next-auth/react";
import { LogOut, SunMoon } from "lucide-react";
export function Logout() {
  return (
    <button className="nav-link" onClick={() => signOut({ callbackUrl: "/login" })}>
      <LogOut size={17} />
      <span>Logout</span>
    </button>
  );
}
export function Theme() {
  return (
    <button
      aria-label="Toggle light or dark theme"
      className="icon-btn"
      onClick={() => {
        const root = document.documentElement;
        root.dataset.theme = root.dataset.theme === "light" ? "dark" : "light";
        localStorage.setItem("theme", root.dataset.theme);
      }}
    >
      <SunMoon size={18} />
    </button>
  );
}
