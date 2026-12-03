"use client";

import { Check, Loader2, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { Fragment, useState } from "react";
import { Cover } from "@/components/track/cover";
import { fmtTime } from "@/lib/utils";
import type { Track } from "@/types/music";

type TrackRowProps = {
  track: Track;
  /** Resolves to false when the track could not be added. */
  onAdd: (track: Track) => Promise<boolean>;
  onRemove?: (track: Track) => void;
};

export const TrackRow = ({ track, onAdd, onRemove }: TrackRowProps) => {
  const [state, setState] = useState<"idle" | "adding" | "added">("idle");

  const handleAdd = async () => {
    if (state !== "idle") return;
    setState("adding");
    const ok = await onAdd(track);
    setState(ok ? "added" : "idle");
    if (ok) setTimeout(() => setState("idle"), 1500);
  };

  return (
    <div className="q-row group flex items-center gap-3 p-[9px_10px] rounded-[11px]">
      <Cover
        src={track.artwork}
        alt={track.album || track.title}
        className="w-10 h-10 rounded-lg object-cover shrink-0"
      />
      <div className="flex-1 min-w-0">
        <p className="text-[13px] font-semibold overflow-hidden whitespace-nowrap text-ellipsis">
          {track.title}
        </p>
        <p className="text-[11px] text-muted mt-0.5 overflow-hidden whitespace-nowrap text-ellipsis">
          <Link
            href={`/artist/${encodeURIComponent(track.artist)}`}
            className="text-inherit no-underline hover:opacity-65 transition-opacity"
          >
            {track.artist}
          </Link>
          {track.album && (
            <Fragment>
              {" "}
              <span className="opacity-40">·</span>{" "}
              <Link
                href={`/album/${encodeURIComponent(track.album)}/${encodeURIComponent(track.artist)}`}
                className="text-inherit no-underline opacity-70 hover:opacity-45 transition-opacity"
              >
                {track.album}
              </Link>
            </Fragment>
          )}
        </p>
      </div>
      <div className="flex items-center gap-1.5 shrink-0">
        <span className="text-[11px] text-muted font-mono">{fmtTime(track.durationMs)}</span>
        {onRemove && (
          <button
            type="button"
            onClick={() => onRemove(track)}
            aria-label="Dismiss suggestion"
            className="w-6 h-6 rounded-full bg-[rgba(255,100,100,0.1)] flex items-center justify-center border-none cursor-pointer shrink-0 opacity-0 group-hover:opacity-100 transition-opacity"
          >
            <Trash2 size={11} color="#ff6b6b" />
          </button>
        )}
        <button
          type="button"
          onClick={handleAdd}
          disabled={state === "adding"}
          aria-label={`Add ${track.title} to the queue`}
          className="w-6 h-6 rounded-full flex items-center justify-center border-none cursor-pointer shrink-0 transition-colors"
          style={{
            background: state === "added" ? "rgba(181,255,71,0.25)" : "rgba(181,255,71,0.12)",
          }}
        >
          {state === "adding" && (
            <Loader2 size={11} color="var(--color-accent)" className="animate-spin-slow" />
          )}
          {state === "added" && <Check size={11} color="var(--color-accent)" />}
          {state === "idle" && <Plus size={12} color="var(--color-accent)" />}
        </button>
      </div>
    </div>
  );
};
