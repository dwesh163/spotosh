import { PlayerProvider } from "@/providers/player";

// Public, like its event stream: the host's kiosk shows this page without signing in.
export default function DisplayLayout({ children }: { children: React.ReactNode }) {
  return <PlayerProvider src="/api/display/events">{children}</PlayerProvider>;
}
