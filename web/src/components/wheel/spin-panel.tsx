"use client";

import { Check, Loader2, Play, Plus, Shuffle } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { addTracks } from "@/actions/queue";
import { Cover } from "@/components/track/cover";
import { Button } from "@/components/ui/button";
import { Wheel } from "@/components/wheel/wheel";
import { useMutation } from "@/hooks/mutation";
import { usePlayer } from "@/hooks/player";
import { useSpin } from "@/hooks/spin";
import { fmtTime } from "@/lib/utils";
import type { Track } from "@/types/music";

export const SpinPanel = () => {
  const { state } = usePlayer();
  const wheel = useSpin();
  const { run: add, pending } = useMutation(addTracks);
  const [addedId, setAddedId] = useState<number | null>(null);

  const label = wheel.landed !== null ? wheel.segments[wheel.landed].label : null;
  // Adding to an idle player starts it, so the button says what will actually happen.
  const idle = !state?.current && (state?.queue.length ?? 0) === 0;

  const handleAdd = async (track: Track) => {
    const result = await add({ tracks: [track], mode: "append" });
    if (result.ok) setAddedId(track.trackId);
  };

  return (
    <div className="flex flex-col items-center gap-9 px-6 py-8">
      <Wheel
        segments={wheel.segments}
        rotation={wheel.rotation}
        durationMs={wheel.durationMs}
        landed={wheel.landed}
        spinning={wheel.spinning}
        onSpin={wheel.spin}
      />

      <div className="w-full max-w-[420px] min-h-[150px]">
        {wheel.landed === null && !wheel.spinning && (
          <p className="text-center text-[13px] text-muted">
            Spin and play whatever the wheel picks.
          </p>
        )}

        {wheel.spinning && label && (
          <p className="flex items-center justify-center gap-2 text-[13px] text-muted">
            <Loader2 size={13} className="animate-spin-slow" />
            Picking a track from {label}…
          </p>
        )}

        {wheel.failed && label && (
          <p className="text-center text-[13px] text-muted">
            Nothing came out of {label}. Spin again.
          </p>
        )}

        {wheel.track && label && (
          <div key={wheel.track.trackId} className="animate-pop-in">
            <div className="flex items-center gap-4 p-4 rounded-[14px] border border-outline bg-surface">
              <Cover
                src={wheel.track.artwork}
                alt={wheel.track.album || wheel.track.title}
                className="w-16 h-16 rounded-[10px] object-cover shrink-0"
                iconSize={20}
              />
              <div className="flex-1 min-w-0">
                <p className="text-[11px] font-bold text-muted tracking-[0.1em] uppercase">
                  {label}
                </p>
                <p className="text-[15px] font-bold mt-1 overflow-hidden whitespace-nowrap text-ellipsis">
                  {wheel.track.title}
                </p>
                <p className="text-[12px] text-muted mt-0.5 overflow-hidden whitespace-nowrap text-ellipsis">
                  <Link
                    href={`/artist/${encodeURIComponent(wheel.track.artist)}`}
                    className="text-inherit no-underline hover:opacity-65 transition-opacity"
                  >
                    {wheel.track.artist}
                  </Link>
                  <span className="opacity-40"> · </span>
                  <span className="font-mono">{fmtTime(wheel.track.durationMs)}</span>
                </p>
              </div>
            </div>

            <div className="flex gap-2 mt-3">
              <Button
                onClick={() => wheel.track && handleAdd(wheel.track)}
                disabled={pending || addedId === wheel.track.trackId}
                className="flex-1 gap-2"
              >
                {pending ? (
                  <Loader2 size={15} className="animate-spin-slow" />
                ) : addedId === wheel.track.trackId ? (
                  <Check size={15} />
                ) : idle ? (
                  <Play size={15} />
                ) : (
                  <Plus size={15} />
                )}
                {addedId === wheel.track.trackId ? "Added" : idle ? "Play it" : "Add to queue"}
              </Button>
              <Button
                variant="ghost"
                onClick={wheel.reroll}
                className="gap-2 rounded-xl border border-outline px-4"
              >
                <Shuffle size={14} />
                Another one
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
