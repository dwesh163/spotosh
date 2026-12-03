"use client";

import { cn, fmtTime } from "@/lib/utils";
import type { QueueItem } from "@/types/music";

type ProgressProps = {
  current: QueueItem | null;
  loading: boolean;
  positionMs: number;
  durationMs: number;
  onSeek: (seconds: number) => void;
};

const KEYBOARD_SEEK_STEP = 0.02;

export const Progress = ({ current, loading, positionMs, durationMs, onSeek }: ProgressProps) => {
  const seekable = !!current && !loading && durationMs > 0;
  const ratio = seekable ? Math.min(1, positionMs / durationMs) : 0;
  const seekTo = (r: number) => onSeek(Math.max(0, Math.min(1, r)) * (durationMs / 1000));

  const handleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!seekable) return;
    const rect = e.currentTarget.getBoundingClientRect();
    seekTo((e.clientX - rect.left) / rect.width);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!seekable) return;
    const targets: Record<string, number> = {
      ArrowRight: ratio + KEYBOARD_SEEK_STEP,
      ArrowLeft: ratio - KEYBOARD_SEEK_STEP,
      Home: 0,
      End: 1,
    };
    const target = targets[e.key];
    if (target === undefined) return;
    e.preventDefault();
    seekTo(target);
  };

  return (
    <div>
      <div
        onClick={handleClick}
        onKeyDown={handleKeyDown}
        role="slider"
        tabIndex={seekable ? 0 : -1}
        aria-label="Seek"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(ratio * 100)}
        className={cn(
          "h-1.5 rounded-[3px] bg-muted-2 overflow-hidden",
          seekable ? "cursor-pointer" : "cursor-default",
          current ? "opacity-100" : "opacity-30"
        )}
      >
        {loading ? (
          <div key="loading" className="h-full w-1/3 bg-accent/70 rounded-[3px] animate-pulse" />
        ) : (
          // Keyed by track: a new track's bar starts at its position instead of sliding back
          // from where the loading bar or the previous track left it.
          <div
            key={current?.id ?? "idle"}
            className="h-full bg-accent rounded-[3px] transition-[width] duration-1000 ease-linear"
            style={{ width: `${ratio * 100}%` }}
          />
        )}
      </div>
      <div className="flex justify-between text-[11px] text-muted font-mono mt-[5px]">
        <span>{loading ? "finding audio…" : fmtTime(positionMs)}</span>
        <span>{fmtTime(current ? durationMs : 0)}</span>
      </div>
    </div>
  );
};
