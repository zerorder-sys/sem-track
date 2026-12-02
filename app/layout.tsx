import type { Metadata, Viewport } from "next";
import "@fontsource-variable/inter/wght.css";
import "./globals.css";
import { Providers } from "@/components/pwa";
export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: { default: "SemTrack · Academic workspace", template: "%s · SemTrack" },
  description: "A private academic workspace for semester marks and progress.",
  robots: { index: false, follow: false },
  manifest: "/manifest.webmanifest",
  icons: { icon: "/icons/mark.svg", apple: "/icons/apple.png" },
  appleWebApp: { capable: true, title: "SemTrack" },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#0c1117" };
export default function Root({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="dark" suppressHydrationWarning>
      <body>
        {children}
        <Providers />
      </body>
    </html>
  );
}
