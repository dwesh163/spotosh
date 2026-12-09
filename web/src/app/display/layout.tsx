import { PlayerProvider } from "@/providers/player";

export default function DisplayLayout({ children }: { children: React.ReactNode }) {
  return <PlayerProvider>{children}</PlayerProvider>;
}
