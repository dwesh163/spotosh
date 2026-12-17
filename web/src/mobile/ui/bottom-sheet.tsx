"use client";

import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { animateSpring, project, VelocityTracker } from "@/mobile/lib/spring";

type BottomSheetProps = {
  open: boolean;
  onClose: () => void;
  label: string;
  children: ReactNode;
};

/** A light card that rises from the bottom. Drag the top down, tap outside or press Esc to close. */
export const BottomSheet = ({ open, onClose, label, children }: BottomSheetProps) => {
  const [mounted, setMounted] = useState(open);
  const rootRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const value = useRef(0);
  const velocity = useRef(0);
  const anim = useRef<{ cancel: () => void } | null>(null);
  const drag = useRef<{ startY: number; start: number; tracker: VelocityTracker } | null>(null);

  const set = useCallback((s: number) => {
    value.current = s;
    rootRef.current?.style.setProperty("--s", s.toFixed(4));
  }, []);

  useEffect(() => {
    if (open) setMounted(true);
  }, [open]);

  useEffect(() => {
    if (!mounted) return;
    anim.current?.cancel();
    const target = open ? 1 : 0;
    const run = animateSpring(value.current, target, (s) => set(s), {
      response: 0.32,
      damping: open ? 0.88 : 1,
      velocity: velocity.current,
    });
    velocity.current = 0;
    anim.current = run;
    if (!open) void run.done.then(() => value.current === 0 && setMounted(false));
    return () => run.cancel();
  }, [open, mounted, set]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!mounted) return null;

  const height = () => sheetRef.current?.offsetHeight || 1;

  return (
    <div ref={rootRef} style={{ "--s": 0 } as React.CSSProperties}>
      <button
        type="button"
        aria-label="Fermer"
        tabIndex={-1}
        className="m-sheet-scrim"
        onClick={onClose}
      />
      <div ref={sheetRef} role="dialog" aria-modal="true" aria-label={label} className="m-sheet">
        <div
          className="flex justify-center pt-2.5 pb-2 touch-none"
          onPointerDown={(e) => {
            anim.current?.cancel();
            e.currentTarget.setPointerCapture(e.pointerId);
            const tracker = new VelocityTracker();
            tracker.add(e.clientY);
            drag.current = { startY: e.clientY, start: value.current, tracker };
          }}
          onPointerMove={(e) => {
            const d = drag.current;
            if (!d) return;
            d.tracker.add(e.clientY);
            const dy = e.clientY - d.startY;
            // Up past fully open resists instead of moving freely.
            const s = dy < 0 ? 1 + (-dy / height()) * 0.15 : d.start - dy / height();
            set(Math.max(0, s));
          }}
          onPointerUp={(e) => {
            const d = drag.current;
            drag.current = null;
            if (!d) return;
            d.tracker.add(e.clientY);
            const v = d.tracker.velocity();
            const projected = value.current - project(v) / height();
            velocity.current = -v / height();
            if (projected < 0.6) onClose();
            else {
              anim.current = animateSpring(value.current, 1, (s) => set(s), {
                velocity: velocity.current,
              });
              velocity.current = 0;
            }
          }}
          onPointerCancel={() => {
            drag.current = null;
            anim.current = animateSpring(value.current, 1, (s) => set(s));
          }}
        >
          <span className="w-10 h-[5px] rounded-full bg-[var(--m-fill-2)]" />
        </div>
        {children}
      </div>
    </div>
  );
};
