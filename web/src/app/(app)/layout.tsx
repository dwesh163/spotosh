import { Dices, Disc3, History, LogOut } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { signOutAction } from "@/actions/auth";
import { LeftPanel } from "@/components/player/left-panel";
import { Cover } from "@/components/track/cover";
import { Button } from "@/components/ui/button";
import { auth } from "@/lib/auth/server";
import { PlayerProvider } from "@/providers/player";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  // The proxy is only a first gate: this is the check that actually protects the pages.
  const session = await auth();
  if (!session?.user) redirect("/login");

  return (
    <PlayerProvider>
      <div className="h-[100dvh] flex flex-col bg-bg font-display overflow-hidden">
        <header className="flex items-center justify-between px-6 py-3.5 border-b border-outline shrink-0 z-10">
          <Link href="/" className="flex items-center gap-2.5 no-underline text-foreground">
            <div className="w-8 h-8 bg-accent rounded-[9px] flex items-center justify-center">
              <Disc3 size={16} color="#000" />
            </div>
            <span className="text-base font-extrabold tracking-[0.14em] uppercase">SPOTOSH</span>
          </Link>

          <div className="flex items-center gap-3">
            <Button variant="icon" size="icon-sm" asChild>
              <Link href="/spin" title="Spin the wheel" aria-label="Spin the wheel">
                <Dices size={15} />
              </Link>
            </Button>

            <Button variant="icon" size="icon-sm" asChild>
              <Link href="/history" title="History" aria-label="History">
                <History size={15} />
              </Link>
            </Button>

            {session.user.image && (
              <Cover
                src={session.user.image}
                alt={session.user.name ?? "User"}
                className="w-7 h-7 rounded-full object-cover"
              />
            )}

            <form action={signOutAction}>
              <Button
                variant="icon"
                size="icon-sm"
                type="submit"
                title="Sign out"
                aria-label="Sign out"
              >
                <LogOut size={15} />
              </Button>
            </form>
          </div>
        </header>

        <div className="flex flex-1 overflow-hidden">
          <LeftPanel />
          <main className="flex-1 flex flex-col overflow-hidden">{children}</main>
        </div>
      </div>
    </PlayerProvider>
  );
}
