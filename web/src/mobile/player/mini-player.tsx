"use client";

import { Loader2, Pause, Play, Radio } from "lucide-react";
import type { Remote } from "@/mobile/player/use-remote";
import { Art } from "@/mobile/ui/art";

type MiniPlayerProps = { remote: Remote; onOpen: () => void };

/** The bar at the bottom of every screen, on the dark base. Tap or swipe up to open. */
export const MiniPlayer = ({ remote, onOpen }: MiniPlayerProps) => {
  const { current, state, loading, wantsPlay, hasTrack, positionMs, durationMs } = remote;
  const ratio = current && durationMs > 0 ? Math.min(1, positionMs / durationMs) : 0;
  const listeners = state?.listeners ?? 0;

  return (
    <div className="h-full flex items-center gap-3.5 pl-5 pr-4 pt-1.5">
      <button
        type="button"
        onClick={onOpen}
        aria-label="Ouvrir le lecteur"
        className="flex-1 min-w-0 flex items-center gap-3.5 text-left"
      >
        <Art
          key={current?.id ?? "none"}
          src={current?.artwork ?? ""}
          alt={current?.album || current?.title || "Rien en lecture"}
          dark
          className="w-12 h-12 rounded-[11px] shrink-0"
        />
        <span className="flex-1 min-w-0">
          <span className="block text-[15px] font-bold text-[var(--m-ink)] truncate leading-tight">
            {current?.title ?? (hasTrack ? "Prêt à jouer" : "Rien en lecture")}
          </span>
          <span className="block text-[13px] text-[var(--m-on-dark-2)] truncate mt-0.5">
            {current?.artist ??
              (hasTrack ? `${remote.queued} titres en attente` : "Ajoute des titres")}
          </span>
          <span className="block mt-2 h-[2px] rounded-full bg-[var(--m-dark-3)] overflow-hidden">
            <span
              key={current?.id ?? "idle"}
              className="block h-full bg-[var(--m-accent)] rounded-full transition-[width] duration-1000 ease-linear"
              style={{ width: `${loading ? 0 : ratio * 100}%` }}
            />
          </span>
        </span>
      </button>

      <div
        className="relative w-10 h-10 rounded-full bg-[var(--m-dark-2)] text-[var(--m-on-dark-2)] flex items-center justify-center shrink-0"
        role="img"
        aria-label={`${listeners} à l'écoute`}
        title={`${listeners} à l'écoute`}
      >
        <Radio size={17} />
        {listeners > 0 && (
          <span className="absolute -top-0.5 -right-0.5 min-w-4 h-4 px-1 rounded-full bg-[var(--m-accent)] text-[var(--m-on-accent)] text-[10px] font-bold leading-4 text-center">
            {listeners}
          </span>
        )}
      </div>

      <button
        type="button"
        onClick={remote.togglePlay}
        disabled={!hasTrack}
        aria-label={wantsPlay ? "Pause" : "Lecture"}
        className="m-press w-10 h-10 rounded-full bg-[var(--m-accent)] text-[var(--m-on-accent)] flex items-center justify-center shrink-0"
      >
        {loading && wantsPlay ? (
          <Loader2 size={17} className="m-spin" />
        ) : wantsPlay ? (
          <Pause size={17} fill="currentColor" strokeWidth={0} />
        ) : (
          <Play size={17} fill="currentColor" strokeWidth={0} className="ml-0.5" />
        )}
      </button>
    </div>
  );
};
