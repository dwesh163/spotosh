"use client";

import { Volume1, Volume2, VolumeX } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

type VolumeSliderProps = {
  volume: number;
  muted: boolean;
  onVolume: (value: number) => void;
  onMute: (muted: boolean) => void;
  /** Replaces the speaker icon on the right (e.g. a close button). */
  trailing?: ReactNode;
  /** Called on every touch, so a parent can keep the slider open while it is used. */
  onActivity?: () => void;
};

const SEND_EVERY_MS = 150;
const SETTLE_MS = 400;

/** The server's volume (the speakers', not the phone's). */
export const VolumeSlider = ({
  volume,
  muted,
  onVolume,
  onMute,
  trailing,
  onActivity,
}: VolumeSliderProps) => {
  const [local, setLocal] = useState(volume);
  const [dragging, setDragging] = useState(false);
  const holding = useRef(false);
  const lastSent = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const barRef = useRef<HTMLDivElement>(null);

  // Follow the server (another phone, a reconnect) unless a finger is on the slider.
  useEffect(() => {
    if (!holding.current) setLocal(volume);
  }, [volume]);
  useEffect(() => () => clearTimeout(timer.current), []);

  const push = (value: number) => {
    onActivity?.();
    setLocal(value);
    holding.current = true;
    clearTimeout(timer.current);
    // Actions run one at a time: sending on every pixel of a drag would queue up dozens.
    const wait = SEND_EVERY_MS - (Date.now() - lastSent.current);
    const send = () => {
      lastSent.current = Date.now();
      onVolume(value);
      timer.current = setTimeout(() => {
        holding.current = false;
      }, SETTLE_MS);
    };
    if (wait <= 0) send();
    else timer.current = setTimeout(send, wait);
  };

  const valueAt = (clientX: number) => {
    const rect = barRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0) return local;
    return Math.round(Math.max(0, Math.min(1, (clientX - rect.left) / rect.width)) * 100);
  };

  const shown = muted ? 0 : local;

  return (
    <div className="flex items-center gap-3" data-no-drag>
      <button
        type="button"
        onClick={() => onMute(!muted)}
        aria-label={muted ? "Rétablir le son" : "Couper le son"}
        className="m-press w-9 h-9 -ml-2 flex items-center justify-center text-[var(--m-on-dark-2)]"
      >
        {shown === 0 ? <VolumeX size={18} /> : <Volume1 size={18} />}
      </button>
      <div
        ref={barRef}
        role="slider"
        tabIndex={0}
        aria-label="Volume"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={shown}
        onPointerDown={(e) => {
          e.stopPropagation();
          e.currentTarget.setPointerCapture(e.pointerId);
          setDragging(true);
          push(valueAt(e.clientX));
        }}
        onPointerMove={(e) => dragging && push(valueAt(e.clientX))}
        onPointerUp={() => setDragging(false)}
        onPointerCancel={() => setDragging(false)}
        onKeyDown={(e) => {
          const step = e.key === "ArrowRight" ? 5 : e.key === "ArrowLeft" ? -5 : 0;
          if (!step) return;
          e.preventDefault();
          push(Math.max(0, Math.min(100, shown + step)));
        }}
        className="relative flex-1 h-8 flex items-center touch-none outline-none"
      >
        <div
          className={cn(
            "w-full rounded-full bg-[var(--m-dark-3)] overflow-hidden transition-[height] duration-150",
            dragging ? "h-[10px]" : "h-[6px]"
          )}
        >
          <div
            className="h-full bg-[var(--m-accent)] rounded-full"
            style={{ width: `${shown}%` }}
          />
        </div>
      </div>
      {trailing ?? <Volume2 size={18} className="text-[var(--m-on-dark-2)] shrink-0" aria-hidden />}
    </div>
  );
};
