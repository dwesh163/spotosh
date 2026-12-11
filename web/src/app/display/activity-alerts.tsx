"use client";

import { Plus, SkipForward } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Avatar } from "@/components/ui/avatar";
import { usePlayer } from "@/hooks/player";
import { cn } from "@/lib/utils";
import type { Activity } from "@/types/music";

const SHOW_MS = 5_000;
const MAX_SHOWN = 3;

function describe({ kind, by, title, count }: Activity) {
  const track = `« ${title} »${count > 1 ? ` et ${count - 1} autre${count > 2 ? "s" : ""}` : ""}`;
  if (kind === "skip")
    return by
      ? { who: by.name, what: `a passé ${track}` }
      : { who: null, what: `${track} a été passé` };
  return by
    ? { who: by.name, what: `a ajouté ${track}` }
    : { who: null, what: `${track} ${count > 1 ? "ont été ajoutés" : "a été ajouté"}` };
}

/**
 * Bottom-centre announcements on /display when someone skips or adds a track: each one stays a
 * few seconds, the newest at the bottom. `lite` drops the blur and the animation, and keeps them
 * nearly opaque, as they lie over text.
 */
export function ActivityAlerts({ lite }: { lite: boolean }) {
  const { activity } = usePlayer();
  const [shown, setShown] = useState<Activity[]>([]);
  // One timer per alert: a new alert must not cancel the removal of the previous one.
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());

  useEffect(() => {
    if (!activity) return;
    setShown((list) => [...list.filter((a) => a.id !== activity.id), activity].slice(-MAX_SHOWN));
    const timer = setTimeout(() => {
      timers.current.delete(timer);
      setShown((list) => list.filter((a) => a.id !== activity.id));
    }, SHOW_MS);
    timers.current.add(timer);
  }, [activity]);

  useEffect(() => {
    const pending = timers.current;
    return () => {
      for (const timer of pending) clearTimeout(timer);
    };
  }, []);

  if (shown.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="pointer-events-none absolute inset-x-0 bottom-[4vmin] z-10 flex flex-col items-center gap-[1.5vmin] px-[4vmin]"
    >
      {shown.map((item) => {
        const { who, what } = describe(item);
        return (
          <div
            key={item.id}
            className={cn(
              "max-w-full flex items-center gap-[1.8vmin] rounded-full border border-outline py-[1.2vmin] pl-[1.2vmin] pr-[3vmin] text-[3vmin] shadow-2xl",
              lite ? "bg-card/90" : "bg-card/90 backdrop-blur-md animate-fade-up"
            )}
          >
            {item.by ? (
              <Avatar adder={item.by} className="h-[6vmin] w-[6vmin] text-[2.8vmin]" />
            ) : (
              <span className="h-[6vmin] w-[6vmin] shrink-0 rounded-full bg-accent/20 flex items-center justify-center text-accent [&_svg]:h-[3vmin] [&_svg]:w-[3vmin]">
                {item.kind === "skip" ? <SkipForward /> : <Plus />}
              </span>
            )}
            <p className="truncate">
              {who && <span className="font-bold">{who} </span>}
              <span className="text-muted">{what}</span>
            </p>
          </div>
        );
      })}
    </div>
  );
}
