"use client";

import { createContext, type ReactNode, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import type { Activity, PlayerState } from "@/types/music";
import { activitySchema, playerStateSchema, progressSchema } from "@/validations/player";

export type Connection = "connecting" | "live" | "reconnecting";

type PlayerContextValue = {
  state: PlayerState | null;
  connection: Connection;
  /** The latest skip or add someone made, as it happens (never replayed on connect). */
  activity: Activity | null;
};

export const PlayerContext = createContext<PlayerContextValue>({
  state: null,
  connection: "connecting",
  activity: null,
});

const MIN_RETRY_MS = 1_000;
const MAX_RETRY_MS = 15_000;
// The server sends a keep-alive every 10 s: silence for this long means the link is dead even
// if the browser has not noticed (sleeping laptop, proxy that dropped the connection).
const STALE_AFTER_MS = 35_000;
const WAKE_STALE_AFTER_MS = 15_000;

function parseJson(data: string): unknown {
  try {
    return JSON.parse(data);
  } catch {
    return null;
  }
}

/**
 * The single connection to the music server, shared by every component below it. `src` is the
 * event stream to follow: the signed-in one by default, the public one for /display.
 */
export function PlayerProvider({
  children,
  src = "/api/events",
}: {
  children: ReactNode;
  src?: string;
}) {
  const [state, setState] = useState<PlayerState | null>(null);
  const [connection, setConnection] = useState<Connection>("connecting");
  const [activity, setActivity] = useState<Activity | null>(null);
  const lastEventAt = useRef(Date.now());
  const seenFirstState = useRef(false);
  const lastErrorAt = useRef<number | null>(null);

  useEffect(() => {
    let source: EventSource | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    let retryDelay = MIN_RETRY_MS;
    let disposed = false;

    const touch = () => {
      lastEventAt.current = Date.now();
      retryDelay = MIN_RETRY_MS;
    };

    const open = () => {
      if (disposed) return;
      clearTimeout(retryTimer);
      source?.close();
      const next = new EventSource(src);
      source = next;

      next.addEventListener("open", () => {
        touch();
        setConnection("live");
      });

      next.addEventListener("state", (event) => {
        touch();
        setConnection("live");
        const parsed = playerStateSchema.safeParse(parseJson((event as MessageEvent).data));
        if (!parsed.success) return;
        const incoming = parsed.data;

        // Announce a failure once, when it happens: not again on every page load.
        if (!seenFirstState.current) {
          seenFirstState.current = true;
          lastErrorAt.current = incoming.error?.at ?? null;
        } else if (incoming.error && incoming.error.at !== lastErrorAt.current) {
          lastErrorAt.current = incoming.error.at;
          toast.error(
            incoming.error.track
              ? `${incoming.error.track}: ${incoming.error.message}`
              : incoming.error.message
          );
        }
        setState(incoming);
      });

      next.addEventListener("progress", (event) => {
        touch();
        const parsed = progressSchema.safeParse(parseJson((event as MessageEvent).data));
        if (!parsed.success) return;
        const { positionMs, durationMs } = parsed.data;
        setState((prev) => (prev?.current ? { ...prev, positionMs, durationMs } : prev));
      });

      next.addEventListener("activity", (event) => {
        touch();
        const parsed = activitySchema.safeParse(parseJson((event as MessageEvent).data));
        if (parsed.success) setActivity(parsed.data);
      });

      next.addEventListener("error", () => {
        next.close();
        if (source === next) source = null;
        setConnection("reconnecting");
        retryTimer = setTimeout(open, retryDelay);
        retryDelay = Math.min(retryDelay * 2, MAX_RETRY_MS);
      });
    };

    const reconnect = () => {
      setConnection("reconnecting");
      open();
    };

    const watchdog = setInterval(() => {
      if (Date.now() - lastEventAt.current > STALE_AFTER_MS) reconnect();
    }, 5_000);

    const wake = () => {
      if (document.visibilityState === "hidden") return;
      if (Date.now() - lastEventAt.current > WAKE_STALE_AFTER_MS) reconnect();
    };
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("online", wake);

    open();

    return () => {
      disposed = true;
      clearTimeout(retryTimer);
      clearInterval(watchdog);
      document.removeEventListener("visibilitychange", wake);
      window.removeEventListener("online", wake);
      source?.close();
    };
  }, [src]);

  return (
    <PlayerContext.Provider value={{ state, connection, activity }}>
      {children}
    </PlayerContext.Provider>
  );
}
