"use client";

import { useCallback, useRef, useState } from "react";
import { getJson } from "@/lib/fetcher";
import type { Track } from "@/types/music";

const DEBOUNCE_MS = 380;

export const useSearch = () => {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Track[]>([]);
  const [searching, setSearching] = useState(false);
  const [failed, setFailed] = useState(false);
  const [showResults, setShowResults] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const abortRef = useRef<AbortController | null>(null);

  const reset = useCallback(() => {
    clearTimeout(debounceRef.current);
    abortRef.current?.abort();
    setResults([]);
    setSearching(false);
    setFailed(false);
    setShowResults(false);
  }, []);

  const handleSearch = useCallback(
    (q: string) => {
      setQuery(q);
      clearTimeout(debounceRef.current);
      if (!q.trim()) return reset();

      setShowResults(true);
      debounceRef.current = setTimeout(async () => {
        // A slow answer to an old query must never overwrite the answer to the current one.
        abortRef.current?.abort();
        const controller = new AbortController();
        abortRef.current = controller;
        setSearching(true);
        setFailed(false);
        try {
          setResults(
            await getJson<Track[]>(
              `/api/search?q=${encodeURIComponent(q.trim())}`,
              controller.signal
            )
          );
        } catch {
          if (controller.signal.aborted) return;
          setResults([]);
          setFailed(true);
        } finally {
          if (abortRef.current === controller) setSearching(false);
        }
      }, DEBOUNCE_MS);
    },
    [reset]
  );

  const clearSearch = useCallback(() => {
    setQuery("");
    reset();
  }, [reset]);

  return {
    query,
    results,
    searching,
    failed,
    showResults,
    setShowResults,
    handleSearch,
    clearSearch,
  };
};
