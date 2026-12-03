"use client";

import { useCallback } from "react";
import { addTracks } from "@/actions/queue";
import { TrackRow } from "@/components/track/row";
import { useMutation } from "@/hooks/mutation";
import type { Track } from "@/types/music";

export const TrackList = ({ tracks }: { tracks: Track[] }) => {
  const { run } = useMutation(addTracks);
  const handleAdd = useCallback(
    async (track: Track) => (await run({ tracks: [track], mode: "append" })).ok,
    [run]
  );

  if (tracks.length === 0) {
    return (
      <div className="flex flex-col items-center gap-3 py-16 text-muted">
        <p className="text-sm">No tracks found</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-px">
      {tracks.map((track) => (
        <TrackRow key={track.trackId} track={track} onAdd={handleAdd} />
      ))}
    </div>
  );
};
