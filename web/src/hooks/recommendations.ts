"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { addTracks } from "@/actions/queue";
import { getJson } from "@/lib/fetcher";
import type { PlayerState, Track } from "@/types/music";

type Seed = { artist: string; title: string };

// A played track can be recommended again after this long, so one long session does not
// permanently blacklist what it has already played.
const RECENT_WINDOW_MS = 5 * 60 * 60 * 1000;
const HISTORY_SEEDS = 3;
const QUEUE_SEEDS = 5;
const AUTOFILL_COUNT = 5;

/** Similar tracks for every seed, merged. Throws only if every single lookup failed. */
async function fetchSimilar(seeds: Seed[], signal: AbortSignal): Promise<Track[]> {
  const settled = await Promise.allSettled(
    seeds.map((s) =>
      getJson<Track[]>(
        `/api/similar?artist=${encodeURIComponent(s.artist)}&track=${encodeURIComponent(s.title)}`,
        signal
      )
    )
  );
  if (settled.length > 0 && settled.every((r) => r.status === "rejected")) {
    throw new Error("recommendations unavailable");
  }
  const seen = new Set<number>();
  const merged: Track[] = [];
  for (const result of settled) {
    if (result.status !== "fulfilled") continue;
    for (const track of result.value) {
      if (seen.has(track.trackId)) continue;
      seen.add(track.trackId);
      merged.push(track);
    }
  }
  return merged;
}

export const useRecommendations = (state: PlayerState | null) => {
  const [recommendations, setRecommendations] = useState<Track[]>([]);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const autoFilledRef = useRef(false);

  const load = useCallback(async (seeds: Seed[]) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(true);
    setFailed(false);
    try {
      const merged = await fetchSimilar(seeds, controller.signal);
      if (controller.signal.aborted) return;
      setRecommendations(merged);
    } catch {
      if (controller.signal.aborted) return;
      setRecommendations([]);
      setFailed(true);
    } finally {
      if (abortRef.current === controller) setLoading(false);
    }
  }, []);

  // New suggestions whenever the most recently played track changes.
  const latestPlayedId = state?.recent[0]?.id;
  // biome-ignore lint/correctness/useExhaustiveDependencies: only the latest played track should trigger a refetch, not every state update
  useEffect(() => {
    if (!state || state.recent.length === 0) return;
    void load(
      state.recent.slice(0, HISTORY_SEEDS).map((t) => ({ artist: t.artist, title: t.title }))
    );
  }, [latestPlayedId, load]);

  const queue = state?.queue;
  const refresh = useCallback(() => {
    if (!queue || queue.length === 0) return;
    void load(queue.slice(0, QUEUE_SEEDS).map((t) => ({ artist: t.artist, title: t.title })));
  }, [queue, load]);

  // Anything already playing, queued or played recently is not worth suggesting.
  const visible = useMemo(() => {
    if (!state) return recommendations;
    const excluded = new Set<number>();
    for (const item of state.queue) excluded.add(item.trackId);
    const cutoff = Date.now() - RECENT_WINDOW_MS;
    for (const item of state.recent) if (item.playedAt >= cutoff) excluded.add(item.trackId);
    if (state.current) excluded.add(state.current.trackId);
    return recommendations.filter((t) => !excluded.has(t.trackId));
  }, [recommendations, state]);

  // "Radio": when nothing is playing, queue a few suggestions. Every open tab runs this, so the
  // server accepts only the first request (`autofill`) and refuses the rest.
  const status = state?.status;
  useEffect(() => {
    if (status !== "idle") autoFilledRef.current = false;
  }, [status]);

  const idle = !!state && state.status === "idle" && state.queue.length === 0 && !state.error;
  useEffect(() => {
    if (!idle || autoFilledRef.current || visible.length === 0) return;
    autoFilledRef.current = true;
    void addTracks({ tracks: visible.slice(0, AUTOFILL_COUNT), mode: "autofill" });
  }, [idle, visible]);

  const remove = useCallback(
    (track: Track) => setRecommendations((prev) => prev.filter((t) => t.trackId !== track.trackId)),
    []
  );

  return {
    recommendations: visible,
    loading,
    failed,
    refresh,
    remove,
    canRefresh: (queue?.length ?? 0) > 0,
  };
};
