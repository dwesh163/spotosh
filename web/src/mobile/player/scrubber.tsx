"use client";

import { useRef, useState } from "react";
import { cn, fmtTime } from "@/lib/utils";
import { fmtRemaining } from "@/mobile/lib/links";

type ScrubberProps = {
  trackKey: string;
  positionMs: number;
  durationMs: number;
  seekable: boolean;
  loading: boolean;
  onSeek: (seconds: number) => void;
};

const KEY_STEP = 0.02;

/**
 * The thin bar of the reference, with a knob. It follows the finger 1:1 and only sends the seek
 * on release; between server ticks the bar glides for a second, like the server's own clock.
 */
export const Scrubber = ({
  trackKey,
  positionMs,
  durationMs,
  seekable,
  loading,
  onSeek,
}: ScrubberProps) => {
  const [dragRatio, setDragRatio] = useState<number | null>(null);
  const barRef = useRef<HTMLDivElement>(null);

  const live = durationMs > 0 ? Math.min(1, positionMs / durationMs) : 0;
  const ratio = dragRatio ?? (seekable ? live : 0);
  const shownMs = ratio * durationMs;

  const ratioAt = (clientX: number) => {
    const rect = barRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0) return 0;
    return Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!seekable) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragRatio(ratioAt(e.clientX));
  };
  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragRatio === null) return;
    setDragRatio(ratioAt(e.clientX));
  };
  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragRatio === null) return;
    const r = ratioAt(e.clientX);
    setDragRatio(null);
    onSeek((r * durationMs) / 1000);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!seekable) return;
    const targets: Record<string, number> = {
      ArrowRight: ratio + KEY_STEP,
      ArrowLeft: ratio - KEY_STEP,
      Home: 0,
      End: 1,
    };
    const target = targets[e.key];
    if (target === undefined) return;
    e.preventDefault();
    onSeek((Math.max(0, Math.min(1, target)) * durationMs) / 1000);
  };

  const dragging = dragRatio !== null;

  return (
    <div data-no-drag>
      <div
        ref={barRef}
        role="slider"
        tabIndex={seekable ? 0 : -1}
        aria-label="Position dans le titre"
        aria-valuemin={0}
        aria-valuemax={Math.round(durationMs / 1000)}
        aria-valuenow={Math.round(shownMs / 1000)}
        aria-valuetext={fmtTime(shownMs)}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={() => setDragRatio(null)}
        onKeyDown={onKeyDown}
        className="relative h-7 flex items-center touch-none outline-none"
      >
        <div
          className={cn(
            "relative w-full rounded-full bg-[var(--m-dark-3)] transition-[height] duration-150",
            dragging ? "h-[7px]" : "h-[3px]"
          )}
        >
          {loading ? (
            <div className="absolute inset-0 rounded-full m-dark-skeleton opacity-80" />
          ) : (
            <div
              key={trackKey}
              className={cn(
                "absolute left-0 top-0 h-full rounded-full bg-[var(--m-accent)]",
                !dragging && "transition-[width] duration-1000 ease-linear"
              )}
              style={{ width: `${ratio * 100}%` }}
            />
          )}
        </div>
        {seekable && !loading && (
          <div
            key={`${trackKey}-knob`}
            aria-hidden
            className={cn(
              "absolute top-1/2 w-[5px] rounded-full bg-[var(--m-accent)] shadow-[0_0_0_3px_var(--m-dark)]",
              dragging ? "h-[20px]" : "h-[14px]",
              !dragging && "transition-[left,height] duration-1000 ease-linear"
            )}
            style={{ left: `calc(${ratio * 100}% - 2.5px)`, transform: "translateY(-50%)" }}
          />
        )}
      </div>
      <div className="flex justify-between text-[12px] tabular-nums text-[var(--m-on-dark-2)] -mt-0.5">
        <span>{loading ? "Recherche de l'audio…" : fmtTime(seekable ? shownMs : 0)}</span>
        <span>{seekable && !loading ? fmtRemaining(shownMs, durationMs) : fmtTime(0)}</span>
      </div>
    </div>
  );
};
