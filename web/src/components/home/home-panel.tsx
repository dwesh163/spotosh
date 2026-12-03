"use client";

import { Loader2, RefreshCw, Search, Sparkles, X } from "lucide-react";
import { useCallback, useState } from "react";
import { toast } from "sonner";
import { addTracks, removeFromQueue } from "@/actions/queue";
import { GenreChips } from "@/components/queue/genres";
import { QueueList } from "@/components/queue/list";
import { TrackRow } from "@/components/track/row";
import { Input } from "@/components/ui/input";
import { useMutation } from "@/hooks/mutation";
import { usePlayer } from "@/hooks/player";
import { useRecommendations } from "@/hooks/recommendations";
import { useSearch } from "@/hooks/search";
import { getJson } from "@/lib/fetcher";
import type { GenrePreset, Track } from "@/types/music";

export const HomePanel = () => {
  const { state } = usePlayer();
  const {
    query,
    results,
    searching,
    failed,
    showResults,
    setShowResults,
    handleSearch,
    clearSearch,
  } = useSearch();
  const recs = useRecommendations(state);
  const { run: add } = useMutation(addTracks);
  const { run: remove } = useMutation(removeFromQueue);
  const [genreLoadingId, setGenreLoadingId] = useState<number | null>(null);

  const handleAdd = useCallback(
    async (track: Track) => {
      const result = await add({ tracks: [track], mode: "append" });
      if (result.ok) clearSearch();
      return result.ok;
    },
    [add, clearSearch]
  );

  const handleRemove = useCallback((id: string) => void remove(id), [remove]);

  const addPreset = useCallback(
    async (preset: GenrePreset) => {
      const id = preset.genreId ?? preset.playlistId;
      if (id == null || genreLoadingId != null) return;
      setGenreLoadingId(id);
      try {
        const kind = preset.genreId != null ? "genre" : "playlist";
        const tracks = await getJson<Track[]>(`/api/${kind}?id=${id}`);
        if (tracks.length === 0) {
          toast.info(`No tracks found for ${preset.label}`);
          return;
        }
        await add({ tracks, mode: "append" });
      } catch {
        toast.error(`Could not load ${preset.label}. Try again in a moment.`);
      } finally {
        setGenreLoadingId(null);
      }
    },
    [add, genreLoadingId]
  );

  const hasResults = showResults && results.length > 0;
  const showRecs =
    recs.recommendations.length > 0 || recs.loading || recs.failed || recs.canRefresh;

  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      <div className="px-6 pt-5 pb-3.5 border-b border-outline shrink-0">
        <div className="relative">
          <div className="relative flex items-center">
            <div className="absolute left-[13px] text-muted flex z-10">
              {searching ? (
                <Loader2 size={15} className="animate-spin-slow" />
              ) : (
                <Search size={15} />
              )}
            </div>
            <Input
              placeholder="Search catalog…"
              aria-label="Search catalog"
              value={query}
              onChange={(e) => handleSearch(e.target.value)}
              onFocus={() => results.length > 0 && setShowResults(true)}
              onBlur={() => setTimeout(() => setShowResults(false), 200)}
              className={hasResults ? "border-accent" : ""}
            />
            {query && (
              <button
                type="button"
                onMouseDown={clearSearch}
                aria-label="Clear search"
                className="absolute right-[11px] bg-transparent border-none cursor-pointer text-muted flex"
              >
                <X size={14} />
              </button>
            )}
          </div>

          {showResults && (hasResults || failed || (!searching && results.length === 0)) && (
            <div className="absolute top-[calc(100%+8px)] left-0 right-0 bg-surface border border-outline rounded-[14px] overflow-hidden z-50 shadow-[0_24px_48px_rgba(0,0,0,0.75)] max-h-[340px] overflow-y-auto animate-fade-up">
              {hasResults ? (
                results.map((track) => (
                  <TrackRow key={track.trackId} track={track} onAdd={handleAdd} />
                ))
              ) : (
                <p className="px-4 py-3.5 text-[13px] text-muted">
                  {failed ? "Search is unavailable right now. Try again." : "No results"}
                </p>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-6 py-3.5">
        <GenreChips onSelect={addPreset} loadingId={genreLoadingId ?? undefined} />
        <QueueList queue={state?.queue ?? null} onRemove={handleRemove} />

        {showRecs && (
          <div className="mt-7">
            <div className="flex items-center gap-2 mb-3 pb-3 border-b border-outline">
              <Sparkles size={13} className="text-muted" />
              <span className="text-[11px] font-bold text-muted tracking-[0.1em] uppercase">
                Recommended
              </span>
              {recs.loading && <Loader2 size={11} className="animate-spin-slow text-muted ml-1" />}
              <button
                type="button"
                onClick={recs.refresh}
                disabled={!recs.canRefresh || recs.loading}
                aria-label="Refresh recommendations from Up Next"
                title="Refresh recommendations from Up Next"
                className="ml-auto w-[26px] h-[26px] flex items-center justify-center rounded-full text-muted hover:bg-white/10 hover:text-foreground transition-colors disabled:opacity-30 disabled:cursor-not-allowed disabled:hover:bg-transparent"
              >
                <RefreshCw size={13} className={recs.loading ? "animate-spin-slow" : ""} />
              </button>
            </div>
            {recs.failed && (
              <p className="text-[12px] text-muted">Recommendations are unavailable right now.</p>
            )}
            {recs.recommendations.length > 0 && (
              <div className="flex flex-col gap-px">
                {recs.recommendations.map((track) => (
                  <TrackRow
                    key={track.trackId}
                    track={track}
                    onAdd={handleAdd}
                    onRemove={recs.remove}
                  />
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
