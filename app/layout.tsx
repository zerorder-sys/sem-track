import type { Metadata, Viewport } from "next";
import "@fontsource-variable/inter/wght.css";
import "./globals.css";
import { Providers } from "@/components/pwa";
import { LiquidGlass } from "@/components/ui/liquid-glass";
import { GlassLight } from "@/components/ui/glass-light";
import { AppearanceSync } from "@/components/ui/appearance-sync";
import { Wallpaper } from "@/components/ui/wallpaper";
export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: { default: "SemTrack · Academic workspace", template: "%s · SemTrack" },
  description: "A private academic workspace for semester marks and progress.",
  robots: { index: false, follow: false },
  manifest: "/manifest.webmanifest",
  icons: { icon: "/icons/mark.svg", apple: "/icons/apple.png" },
  appleWebApp: { capable: true, title: "SemTrack" },
};
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#05080f" },
    { media: "(prefers-color-scheme: light)", color: "#eaf0f7" },
  ],
};
export default function Root({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="dark" data-quality="high" suppressHydrationWarning>
      <body>
        <AppearanceSync />
        <LiquidGlass />
        <GlassLight />
        <Wallpaper />
        {children}
        <Providers />
      </body>
    </html>
  );
}
