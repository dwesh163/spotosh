"use client";

import { useEffect, useRef, useState } from "react";
import { cn, fmtTime } from "@/lib/utils";

type TimelineProps = {
  lite: boolean;
  /** Something is playing and the screen may control it. */
  seekable: boolean;
  positionMs: number;
  durationMs: number;
  onSeek: (seconds: number) => void;
};

const KEYBOARD_STEP = 0.02;
// After a seek, show the target until the server's position gets there (or gives up).
const PENDING_TOLERANCE_MS = 2_000;
const PENDING_MAX_MS = 4_000;

/**
 * The progress bar of /display, and a timeline when the screen has controls: tap or drag it, and
 * the seek is sent when the finger lifts. While dragging, the time follows the finger.
 */
export function Timeline({ lite, seekable, positionMs, durationMs, onSeek }: TimelineProps) {
  const bar = useRef<HTMLDivElement>(null);
  const [dragMs, setDragMs] = useState<number | null>(null);
  const [pending, setPending] = useState<{ ms: number; at: number } | null>(null);

  // Forget the pending target once the server is there, or after a while if it never gets there.
  useEffect(() => {
    if (!pending) return;
    if (Math.abs(positionMs - pending.ms) < PENDING_TOLERANCE_MS) {
      setPending(null);
      return;
    }
    const timer = setTimeout(
      () => setPending(null),
      Math.max(0, PENDING_MAX_MS - (Date.now() - pending.at))
    );
    return () => clearTimeout(timer);
  }, [pending, positionMs]);

  const active = seekable && durationMs > 0;
  const shownMs = dragMs ?? pending?.ms ?? positionMs;
  const ratio = durationMs > 0 ? Math.min(1, Math.max(0, shownMs / durationMs)) : 0;

  const msAt = (clientX: number) => {
    const rect = bar.current?.getBoundingClientRect();
    if (!rect || rect.width === 0) return 0;
    return Math.min(1, Math.max(0, (clientX - rect.left) / rect.width)) * durationMs;
  };

  const commit = (ms: number) => {
    setDragMs(null);
    setPending({ ms, at: Date.now() });
    onSeek(ms / 1000);
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!active) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragMs(msAt(e.clientX));
  };
  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragMs !== null) setDragMs(msAt(e.clientX));
  };
  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragMs !== null) commit(msAt(e.clientX));
  };
  const onPointerCancel = () => setDragMs(null);

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!active) return;
    const targets: Record<string, number> = {
      ArrowRight: ratio + KEYBOARD_STEP,
      ArrowLeft: ratio - KEYBOARD_STEP,
      Home: 0,
      End: 1,
    };
    const target = targets[e.key];
    if (target === undefined) return;
    e.preventDefault();
    commit(Math.min(1, Math.max(0, target)) * durationMs);
  };

  return (
    <div className="mt-[2vmin]">
      {/* The touch area is taller than the bar, so that a finger finds it. */}
      <div
        role="slider"
        tabIndex={active ? 0 : -1}
        aria-label="Position dans le morceau"
        aria-disabled={!active}
        aria-valuemin={0}
        aria-valuemax={Math.round(durationMs / 1000)}
        aria-valuenow={Math.round(shownMs / 1000)}
        aria-valuetext={`${fmtTime(shownMs)} sur ${fmtTime(durationMs)}`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
        onKeyDown={onKeyDown}
        className={cn(
          "relative py-[2.4vmin] -my-[2.4vmin] touch-none select-none outline-none",
          active && "cursor-pointer"
        )}
      >
        <div ref={bar} className="relative h-[1.2vmin] rounded-full bg-muted-2">
          <div
            className={cn(
              "h-full bg-accent rounded-full",
              // No easing while the finger moves it, or after a jump: it would lag behind.
              !lite && dragMs === null && !pending && "transition-[width] duration-500 ease-linear"
            )}
            style={{ width: `${ratio * 100}%` }}
          />
          {active && (
            <div
              aria-hidden
              className={cn(
                "absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-foreground shadow-lg",
                dragMs !== null ? "h-[4.4vmin] w-[4.4vmin]" : "h-[3.2vmin] w-[3.2vmin]"
              )}
              style={{ left: `${ratio * 100}%` }}
            />
          )}
        </div>
      </div>
      <div className="flex justify-between text-[2.6vmin] text-muted font-mono mt-[1vmin]">
        <span className={cn(dragMs !== null && "text-foreground")}>{fmtTime(shownMs)}</span>
        <span>{fmtTime(durationMs)}</span>
      </div>
    </div>
  );
}
