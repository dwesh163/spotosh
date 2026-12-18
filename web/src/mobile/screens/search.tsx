"use client";

import { Search, SearchX, X } from "lucide-react";
import { useCallback } from "react";
import { addTracks } from "@/actions/queue";
import { useMutation } from "@/hooks/mutation";
import { useSearch } from "@/hooks/search";
import { AddButton } from "@/mobile/ui/add-button";
import { ScreenHeader } from "@/mobile/ui/header";
import { EmptyState, RowSkeleton, TrackRow } from "@/mobile/ui/track-row";
import type { Track } from "@/types/music";

export const MobileSearch = () => {
  const { query, results, searching, failed, handleSearch, clearSearch } = useSearch();
  const { run: add } = useMutation(addTracks);
  const addOne = useCallback(
    async (track: Track) => (await add({ tracks: [track], mode: "append" })).ok,
    [add]
  );

  const typed = query.trim().length > 0;

  return (
    <div>
      <ScreenHeader title="Rechercher" subtitle="Dans tout le catalogue Deezer" />

      <div className="sticky top-0 z-10 px-5 pb-3 pt-1 bg-[var(--m-bg)]">
        <label className="relative flex items-center">
          <Search size={18} className="absolute left-3.5 text-[var(--m-ink-2)]" aria-hidden />
          <input
            type="search"
            inputMode="search"
            enterKeyHint="search"
            autoComplete="off"
            autoCorrect="off"
            // biome-ignore lint/a11y/noAutofocus: this screen exists to type a search
            autoFocus
            placeholder="Titres, artistes, albums"
            aria-label="Rechercher"
            value={query}
            onChange={(e) => handleSearch(e.target.value)}
            className="w-full h-12 rounded-[14px] bg-[var(--m-fill)] pl-11 pr-11 text-[17px] text-[var(--m-ink)] placeholder:text-[var(--m-ink-2)] outline-none focus:ring-2 focus:ring-[var(--m-ink)]/10 [&::-webkit-search-cancel-button]:hidden"
          />
          {query && (
            <button
              type="button"
              onClick={clearSearch}
              aria-label="Effacer la recherche"
              className="m-press absolute right-2 w-8 h-8 rounded-full flex items-center justify-center text-[var(--m-ink-2)]"
            >
              <X size={17} />
            </button>
          )}
        </label>
      </div>

      {!typed ? (
        <EmptyState
          icon={<Search size={26} />}
          title="Que veux-tu écouter ?"
          hint="Touche + pour ajouter un titre à la file. Touche un artiste pour voir ses titres."
        />
      ) : searching && results.length === 0 ? (
        <RowSkeleton />
      ) : failed ? (
        <EmptyState
          icon={<SearchX size={26} />}
          title="Recherche indisponible"
          hint="Réessaie dans un instant."
        />
      ) : results.length === 0 && !searching ? (
        <EmptyState
          icon={<SearchX size={26} />}
          title="Aucun résultat"
          hint={`Rien pour « ${query.trim()} ».`}
        />
      ) : (
        <div className={searching ? "opacity-60 transition-opacity" : "transition-opacity"}>
          {results.map((track) => (
            <TrackRow
              key={track.trackId}
              track={track}
              trailing={
                <AddButton label={`Ajouter ${track.title} à la file`} onAdd={() => addOne(track)} />
              }
            />
          ))}
        </div>
      )}
    </div>
  );
};
