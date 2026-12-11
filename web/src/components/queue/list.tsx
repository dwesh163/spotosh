"use client";

import { Clock, GripVertical, ListMusic, X } from "lucide-react";
import Link from "next/link";
import { Fragment, useEffect, useRef, useState } from "react";
import { reorderQueue } from "@/actions/queue";
import { Cover } from "@/components/track/cover";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { useMutation } from "@/hooks/mutation";
import { cn, fmtTime } from "@/lib/utils";
import type { QueueItem } from "@/types/music";

type QueueListProps = {
  /** null until the first message from the server. */
  queue: QueueItem[] | null;
  onRemove: (id: string) => void;
};

export const QueueList = ({ queue, onRemove }: QueueListProps) => {
  const [items, setItems] = useState<QueueItem[]>(queue ?? []);
  const dragIndex = useRef<number | null>(null);
  const [dragging, setDragging] = useState(false);
  const [dragOver, setDragOver] = useState<number | null>(null);
  const { run: reorder } = useMutation(reorderQueue);

  // Follow the server, except while the user is dragging a row.
  useEffect(() => {
    if (!dragging && queue) setItems(queue);
  }, [queue, dragging]);

  const endDrag = () => {
    setDragOver(null);
    setDragging(false);
    dragIndex.current = null;
  };

  const onDrop = async (e: React.DragEvent, dropIndex: number) => {
    e.preventDefault();
    const from = dragIndex.current;
    endDrag();
    if (from === null || from === dropIndex) return;

    const previous = items;
    const next = [...items];
    const [moved] = next.splice(from, 1);
    if (!moved) return;
    next.splice(dropIndex, 0, moved);
    setItems(next);
    const result = await reorder(next.map((item) => item.id));
    if (!result.ok) setItems(previous);
  };

  return (
    <div>
      <div className="flex items-center gap-2 mb-3 pb-3 border-b border-outline">
        <ListMusic size={13} className="text-muted" />
        <span className="text-[11px] font-bold text-muted tracking-[0.1em] uppercase">Up Next</span>
        <span className="text-[11px] font-mono text-muted bg-muted-3 px-2 py-0.5 rounded-full">
          {items.length}
        </span>
        <Link
          href="/history"
          className="w-[26px] h-[26px] ml-auto flex items-center justify-center rounded-full text-muted hover:bg-white/10 hover:text-foreground transition-colors"
          title="History"
        >
          <Clock size={13} />
        </Link>
      </div>

      {queue && items.length === 0 && (
        <div className="flex flex-col items-center justify-center gap-3 py-10 text-muted animate-fade-up">
          <ListMusic size={38} strokeWidth={1} />
          <p className="text-sm">Queue is empty</p>
          <p className="text-xs opacity-55">Search and add songs above</p>
        </div>
      )}

      <div className="flex flex-col gap-px">
        {items.map((item, i) => (
          // biome-ignore lint/a11y/noStaticElementInteractions: native HTML5 drag-and-drop reordering has no interactive-role equivalent
          <div
            key={item.id}
            draggable
            onDragStart={() => {
              setDragging(true);
              dragIndex.current = i;
            }}
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(i);
            }}
            onDrop={(e) => onDrop(e, i)}
            onDragEnd={endDrag}
            className={cn(
              "q-row group flex items-center gap-3 p-[9px_10px] rounded-[11px] transition-colors",
              !dragging && "animate-slide-right"
            )}
            style={
              dragging
                ? {
                    outline: dragOver === i ? "1px solid rgba(181,255,71,0.35)" : undefined,
                    background: dragOver === i ? "rgba(181,255,71,0.05)" : undefined,
                    opacity: dragIndex.current === i ? 0.4 : 1,
                  }
                : undefined
            }
          >
            <GripVertical
              size={13}
              className="text-muted opacity-0 group-hover:opacity-100 transition-opacity cursor-grab shrink-0"
            />
            <Cover
              src={item.artwork}
              alt={item.album || item.title}
              className="w-10 h-10 rounded-lg object-cover shrink-0"
            />
            <div className="flex-1 min-w-0">
              <p className="text-[13px] font-semibold overflow-hidden whitespace-nowrap text-ellipsis">
                {item.title}
              </p>
              <p className="text-[11px] text-muted mt-0.5 overflow-hidden whitespace-nowrap text-ellipsis">
                <Link
                  href={`/artist/${encodeURIComponent(item.artist)}`}
                  className="text-inherit no-underline hover:opacity-65 transition-opacity"
                >
                  {item.artist}
                </Link>
                {item.album && (
                  <Fragment>
                    {" "}
                    <span className="opacity-40">·</span>{" "}
                    <Link
                      href={`/album/${encodeURIComponent(item.album)}/${encodeURIComponent(item.artist)}`}
                      className="text-inherit no-underline opacity-70 hover:opacity-45 transition-opacity"
                    >
                      {item.album}
                    </Link>
                  </Fragment>
                )}
              </p>
            </div>
            {/* Who added it: a column from the middle of the row (empty for a recommendation);
                on a narrow screen, only the picture next to the duration. */}
            <div className="hidden md:flex flex-1 min-w-0 items-center gap-2 text-[12px] text-muted">
              {item.addedBy && (
                <>
                  <Avatar adder={item.addedBy} className="w-6 h-6 text-[11px]" />
                  <span className="overflow-hidden whitespace-nowrap text-ellipsis">
                    {item.addedBy.name}
                  </span>
                </>
              )}
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {item.addedBy && (
                <span title={`Added by ${item.addedBy.name}`} className="flex md:hidden">
                  <Avatar adder={item.addedBy} className="w-5 h-5 text-[10px]" />
                  <span className="sr-only">Added by {item.addedBy.name}</span>
                </span>
              )}
              <span className="text-[11px] text-muted font-mono">{fmtTime(item.durationMs)}</span>
              <Button
                variant="icon"
                size="icon-sm"
                onClick={() => onRemove(item.id)}
                aria-label={`Remove ${item.title}`}
                className="opacity-0 group-hover:opacity-100 transition-opacity"
              >
                <X size={12} />
              </Button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
