"use client";

import { Loader2, Pause, Play, SkipBack, SkipForward } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type PlayerControlsProps = {
  /** Something is current, or waiting in the queue. */
  hasTrack: boolean;
  /** The user wants it playing (it may still be loading). */
  wantsPlay: boolean;
  loading: boolean;
  canSkipBack: boolean;
  canSkipNext: boolean;
  onTogglePlay: () => void;
  onSkipBack: () => void;
  onSkipNext: () => void;
};

export const PlayerControls = ({
  hasTrack,
  wantsPlay,
  loading,
  canSkipBack,
  canSkipNext,
  onTogglePlay,
  onSkipBack,
  onSkipNext,
}: PlayerControlsProps) => (
  <div className="flex items-center justify-center gap-2.5">
    <Button
      variant="icon"
      size="icon"
      onClick={onSkipBack}
      disabled={!canSkipBack}
      aria-label="Previous"
    >
      <SkipBack size={20} />
    </Button>
    <button
      type="button"
      onClick={onTogglePlay}
      disabled={!hasTrack}
      aria-label={wantsPlay ? "Pause" : "Play"}
      className={cn(
        "w-[54px] h-[54px] rounded-full border-none flex items-center justify-center shrink-0 transition-transform active:scale-95",
        hasTrack
          ? "bg-accent text-black cursor-pointer hover:opacity-90"
          : "bg-muted-2 text-muted cursor-not-allowed"
      )}
    >
      {loading && wantsPlay ? (
        <Loader2 size={20} className="animate-spin-slow" />
      ) : wantsPlay ? (
        <Pause size={20} />
      ) : (
        <Play size={20} className="ml-0.5" />
      )}
    </button>
    <Button
      variant="icon"
      size="icon"
      onClick={onSkipNext}
      disabled={!canSkipNext}
      aria-label="Next"
    >
      <SkipForward size={20} />
    </Button>
  </div>
);
