"use client";

import { Clock, Trash2 } from "lucide-react";
import { useCallback, useState } from "react";
import { removeFromHistory } from "@/actions/history";
import { addTracks } from "@/actions/queue";
import { useMutation } from "@/hooks/mutation";
import { plural } from "@/mobile/lib/links";
import { AddButton } from "@/mobile/ui/add-button";
import { ScreenHeader } from "@/mobile/ui/header";
import { LoadError } from "@/mobile/ui/notice";
import { EmptyState, TrackRow } from "@/mobile/ui/track-row";
import type { HistoryItem } from "@/types/music";

/** "il y a 5 min", like the desktop's `timeAgo`, in French. */
const ago = (ts: number) => {
  const min = Math.floor((Date.now() - ts) / 60_000);
  if (min < 1) return "à l'instant";
  if (min < 60) return `il y a ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `il y a ${h} h`;
  return `il y a ${Math.floor(h / 24)} j`;
};

export const MobileHistory = ({
  initialHistory,
  error,
}: {
  initialHistory: HistoryItem[];
  error: string | null;
}) => {
  const [history, setHistory] = useState(initialHistory);
  const { run: add } = useMutation(addTracks);
  const { run: remove } = useMutation(removeFromHistory);

  const handleRemove = useCallback(
    async (id: string) => {
      const result = await remove(id);
      // "Not found" means it is already gone, which is what the user wanted.
      if (result.ok || result.code === "notFound") {
        setHistory((prev) => prev.filter((h) => h.id !== id));
      }
    },
    [remove]
  );

  return (
    <div>
      <ScreenHeader
        title="Historique"
        subtitle={error ? undefined : plural(history.length, "titre joué", "titres joués")}
      />
      {error ? (
        <LoadError error={error} />
      ) : history.length === 0 ? (
        <EmptyState icon={<Clock size={26} />} title="Rien n'a encore été joué" />
      ) : (
        history.map((item) => (
          <TrackRow
            key={`${item.id}-${item.playedAt}`}
            track={item}
            detail={
              <>
                {item.artist}
                <span className="opacity-50"> · </span>
                {ago(item.playedAt)}
              </>
            }
            trailing={
              <>
                <button
                  type="button"
                  onClick={() => handleRemove(item.id)}
                  aria-label={`Retirer ${item.title} de l'historique`}
                  className="m-press w-9 h-9 rounded-full flex items-center justify-center text-[var(--m-ink-3)]"
                >
                  <Trash2 size={17} />
                </button>
                <AddButton
                  label={`Rejouer ${item.title}`}
                  onAdd={async () => (await add({ tracks: [item], mode: "append" })).ok}
                />
              </>
            }
          />
        ))
      )}
    </div>
  );
};
