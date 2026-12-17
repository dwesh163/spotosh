"use client";

import { Music2 } from "lucide-react";
import { useCallback } from "react";
import { addTracks } from "@/actions/queue";
import { useMutation } from "@/hooks/mutation";
import { AddButton } from "@/mobile/ui/add-button";
import { Art } from "@/mobile/ui/art";
import { ScreenHeader } from "@/mobile/ui/header";
import { LoadError } from "@/mobile/ui/notice";
import { EmptyState, TrackRow } from "@/mobile/ui/track-row";
import type { Track } from "@/types/music";

type TrackScreenProps = {
  kind: "artist" | "album";
  title: string;
  subtitle: string;
  tracks: Track[];
  error: string | null;
};

/** An artist's top tracks or an album's tracklist: a cover, a big title, rows to add. */
export const TrackScreen = ({ kind, title, subtitle, tracks, error }: TrackScreenProps) => {
  const { run } = useMutation(addTracks);
  const addOne = useCallback(
    async (track: Track) => (await run({ tracks: [track], mode: "append" })).ok,
    [run]
  );
  const cover = tracks.find((t) => t.artwork)?.artwork ?? "";

  return (
    <div>
      <ScreenHeader
        title={title}
        subtitle={subtitle}
        hero={
          kind === "album" && cover ? (
            <Art
              src={cover}
              alt={title}
              className="w-[min(62vw,260px)] aspect-square rounded-[22px] shadow-[0_18px_40px_rgb(0_0_0/0.18)] m-fade-in"
            />
          ) : undefined
        }
      />
      {error ? (
        <LoadError error={error} />
      ) : tracks.length === 0 ? (
        <EmptyState icon={<Music2 size={26} />} title="Aucun titre trouvé" />
      ) : (
        tracks.map((track) => (
          <TrackRow
            key={track.trackId}
            track={track}
            trailing={
              <AddButton label={`Ajouter ${track.title} à la file`} onAdd={() => addOne(track)} />
            }
          />
        ))
      )}
    </div>
  );
};
