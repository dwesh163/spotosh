import type { Metadata, Viewport } from "next";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth/server";
import { MobileShell } from "@/mobile/shell";
import { PlayerProvider } from "@/providers/player";
import "@/mobile/mobile.css";

export const metadata: Metadata = {
  title: "Spotosh",
  description: "La télécommande du jukebox partagé",
  manifest: "/m/manifest.webmanifest",
  appleWebApp: { capable: true, title: "Spotosh", statusBarStyle: "black-translucent" },
  icons: { apple: "/m/apple-touch-icon.png", icon: "/m/icon-192.png" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#111116",
};

/** The phone app: its own look, the same player, queue and features as the desktop one. */
export default async function MobileLayout({ children }: { children: React.ReactNode }) {
  // The proxy is only a first gate: this is the check that actually protects the pages.
  const session = await auth();
  if (!session?.user) redirect("/login");

  return (
    <PlayerProvider>
      <MobileShell user={{ name: session.user.name ?? null, image: session.user.image ?? null }}>
        {children}
      </MobileShell>
    </PlayerProvider>
  );
}
