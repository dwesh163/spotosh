"use client";

import { Clock, GripVertical, ListMusic, Search, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { removeFromQueue, reorderQueue } from "@/actions/queue";
import { useMutation } from "@/hooks/mutation";
import { cn, fmtTime } from "@/lib/utils";
import { useMobile } from "@/mobile/context";
import { mobileHref, plural } from "@/mobile/lib/links";
import { useRemote } from "@/mobile/player/use-remote";
import { Art } from "@/mobile/ui/art";
import { CircleButton, ScreenHeader } from "@/mobile/ui/header";
import { EmptyState, RowSkeleton } from "@/mobile/ui/track-row";
import type { QueueItem } from "@/types/music";

const ROW = 72;
const EDGE = 80;
const MAX_AUTOSCROLL = 14;

type Drag = { from: number; startY: number; startScroll: number; y: number; id: number };

const totalLabel = (items: QueueItem[]) => {
  const min = Math.round(items.reduce((sum, i) => sum + i.durationMs, 0) / 60_000);
  return min >= 60 ? `${Math.floor(min / 60)} h ${min % 60} min` : `${min} min`;
};

export const MobileQueue = () => {
  const { navigate } = useMobile();
  const { state, current } = useRemote();
  const queue = state?.queue ?? null;
  const [items, setItems] = useState<QueueItem[]>(queue ?? []);
  const [drag, setDrag] = useState<Drag | null>(null);
  const dragRef = useRef<Drag | null>(null);
  const scroller = useRef<HTMLElement | null>(null);
  const frame = useRef(0);
  const { run: reorder } = useMutation(reorderQueue);
  const { run: remove } = useMutation(removeFromQueue);

  // Follow the server, except while a row is in the user's hand.
  useEffect(() => {
    if (!dragRef.current && queue) setItems(queue);
  }, [queue]);

  const offsetOf = (d: Drag) =>
    d.y - d.startY + ((scroller.current?.scrollTop ?? 0) - d.startScroll);
  const overOf = (d: Drag, count: number) =>
    Math.max(0, Math.min(count - 1, d.from + Math.round(offsetOf(d) / ROW)));

  const update = (next: Drag | null) => {
    dragRef.current = next;
    setDrag(next ? { ...next } : null);
  };

  // While the finger rests near an edge, the list scrolls under it.
  const autoscroll = useCallback(() => {
    const d = dragRef.current;
    const el = scroller.current;
    if (!d || !el) return;
    const rect = el.getBoundingClientRect();
    const speed =
      d.y < rect.top + EDGE
        ? -MAX_AUTOSCROLL * (1 - (d.y - rect.top) / EDGE)
        : d.y > rect.bottom - EDGE
          ? MAX_AUTOSCROLL * (1 - (rect.bottom - d.y) / EDGE)
          : 0;
    if (speed !== 0) {
      el.scrollTop += speed;
      setDrag({ ...d });
    }
    frame.current = requestAnimationFrame(autoscroll);
  }, []);

  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  const startDrag = (e: React.PointerEvent<HTMLElement>, index: number) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    scroller.current = e.currentTarget.closest(".m-scroll");
    update({
      from: index,
      startY: e.clientY,
      startScroll: scroller.current?.scrollTop ?? 0,
      y: e.clientY,
      id: e.pointerId,
    });
    navigator.vibrate?.(8);
    frame.current = requestAnimationFrame(autoscroll);
  };

  const moveDrag = (e: React.PointerEvent<HTMLElement>) => {
    const d = dragRef.current;
    if (!d || d.id !== e.pointerId) return;
    update({ ...d, y: e.clientY });
  };

  const endDrag = async () => {
    const d = dragRef.current;
    cancelAnimationFrame(frame.current);
    if (!d) return;
    const to = overOf(d, items.length);
    update(null);
    if (to === d.from) return;
    const previous = items;
    const next = [...items];
    const [moved] = next.splice(d.from, 1);
    if (!moved) return;
    next.splice(to, 0, moved);
    setItems(next);
    const result = await reorder(next.map((item) => item.id));
    if (!result.ok) setItems(previous);
  };

  const removeItem = async (id: string) => {
    const previous = items;
    setItems((list) => list.filter((item) => item.id !== id));
    const result = await remove(id);
    if (!result.ok && result.code !== "notFound") setItems(previous);
  };

  const over = drag ? overOf(drag, items.length) : null;
  const shiftOf = (i: number) => {
    if (!drag || over === null || i === drag.from) return 0;
    if (drag.from < over && i > drag.from && i <= over) return -ROW;
    if (drag.from > over && i >= over && i < drag.from) return ROW;
    return 0;
  };

  return (
    <div>
      <ScreenHeader
        title="À suivre"
        subtitle={
          queue ? (
            <span>
              {plural(items.length, "titre", "titres")}
              {items.length > 0 && ` · ${totalLabel(items)}`}
            </span>
          ) : undefined
        }
        actions={
          <>
            <CircleButton label="Ajouter des titres" onClick={() => navigate(mobileHref.search)}>
              <Search size={18} strokeWidth={2.2} />
            </CircleButton>
            <CircleButton label="Historique" onClick={() => navigate(mobileHref.history)}>
              <Clock size={18} strokeWidth={2.2} />
            </CircleButton>
          </>
        }
      />

      {current && (
        <div className="mx-5 mb-4 rounded-[20px] bg-[var(--m-surface)] p-3 flex items-center gap-3 shadow-[0_1px_0_var(--m-line)]">
          <Art src={current.artwork} alt={current.title} className="w-14 h-14 rounded-[12px]" />
          <div className="min-w-0 flex-1">
            <p className="text-[12px] font-semibold uppercase tracking-[0.06em] text-[var(--m-accent)]">
              En cours
            </p>
            <p className="text-[16px] font-semibold truncate">{current.title}</p>
            <p className="text-[13px] text-[var(--m-ink-2)] truncate">{current.artist}</p>
          </div>
        </div>
      )}

      {!queue ? (
        <RowSkeleton />
      ) : items.length === 0 ? (
        <EmptyState
          icon={<ListMusic size={26} />}
          title="La file est vide"
          hint="Ajoute des titres depuis la recherche ou les ambiances."
          action={
            <button
              type="button"
              onClick={() => navigate(mobileHref.search)}
              className="m-press h-11 px-6 rounded-full bg-[var(--m-accent)] text-[var(--m-on-accent)] text-[15px] font-bold"
            >
              Rechercher
            </button>
          }
        />
      ) : (
        <ul className="relative" aria-label="File d'attente">
          {items.map((item, i) => {
            const held = drag?.from === i;
            return (
              <li
                key={item.id}
                className={cn(
                  "relative flex items-center gap-3 pl-5 pr-2 bg-[var(--m-bg)]",
                  held &&
                    "z-10 rounded-[16px] bg-[var(--m-surface)] shadow-[0_12px_30px_rgb(0_0_0/0.5)]"
                )}
                style={{
                  height: ROW,
                  transform: `translate3d(0, ${held && drag ? offsetOf(drag) : shiftOf(i)}px, 0) scale(${held ? 1.02 : 1})`,
                  transition:
                    held || !drag ? "none" : "transform 220ms cubic-bezier(0.2, 0.8, 0.2, 1)",
                }}
              >
                <span className="w-5 text-[13px] tabular-nums text-[var(--m-ink-3)] text-right shrink-0">
                  {i + 1}
                </span>
                <Art
                  src={item.artwork}
                  alt={item.title}
                  className="w-12 h-12 rounded-[10px] shrink-0"
                />
                <button
                  type="button"
                  onClick={() => navigate(mobileHref.artist(item.artist))}
                  className="flex-1 min-w-0 text-left"
                >
                  <span className="block text-[16px] font-semibold leading-tight truncate">
                    {item.title}
                  </span>
                  <span className="block text-[13px] text-[var(--m-ink-2)] mt-0.5 truncate">
                    {item.artist}
                    {item.durationMs > 0 && ` · ${fmtTime(item.durationMs)}`}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => removeItem(item.id)}
                  aria-label={`Retirer ${item.title} de la file`}
                  className="m-press w-10 h-10 rounded-full flex items-center justify-center text-[var(--m-ink-2)] shrink-0"
                >
                  <X size={18} />
                </button>
                <button
                  type="button"
                  aria-label={`Déplacer ${item.title}`}
                  title="Maintenir et glisser pour déplacer"
                  onPointerDown={(e) => startDrag(e, i)}
                  onPointerMove={moveDrag}
                  onPointerUp={endDrag}
                  onPointerCancel={endDrag}
                  onKeyDown={async (e) => {
                    const to = e.key === "ArrowUp" ? i - 1 : e.key === "ArrowDown" ? i + 1 : -1;
                    if (to < 0 || to >= items.length) return;
                    e.preventDefault();
                    const previous = items;
                    const next = [...items];
                    const [moved] = next.splice(i, 1);
                    if (!moved) return;
                    next.splice(to, 0, moved);
                    setItems(next);
                    const result = await reorder(next.map((x) => x.id));
                    if (!result.ok) setItems(previous);
                  }}
                  className="w-11 h-12 flex items-center justify-center text-[var(--m-ink-3)] touch-none shrink-0 cursor-grab"
                >
                  <GripVertical size={20} />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};
