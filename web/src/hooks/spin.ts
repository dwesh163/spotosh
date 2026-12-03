"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { WHEEL_SEGMENTS } from "@/constants/wheel";
import { usePlayer } from "@/hooks/player";
import { getJson } from "@/lib/fetcher";
import type { Track } from "@/types/music";

const SPIN_MS = 4_500;
const REDUCED_SPIN_MS = 500;
const TURNS = 5;
const SLICE = 360 / WHEEL_SEGMENTS.length;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const randomOf = <T>(items: T[]): T | undefined => items[Math.floor(Math.random() * items.length)];

/** The wheel angle that puts `index` under the pointer: inside its slice, never on an edge. */
const restingAngle = (index: number) => {
  const inside = SLICE * (0.2 + Math.random() * 0.6);
  return (360 - (index * SLICE + inside)) % 360;
};

export const useSpin = () => {
  const { state } = usePlayer();
  const [rotation, setRotation] = useState(0);
  const [durationMs, setDurationMs] = useState(SPIN_MS);
  const [spinning, setSpinning] = useState(false);
  const [landed, setLanded] = useState<number | null>(null);
  const [track, setTrack] = useState<Track | null>(null);
  const [failed, setFailed] = useState(false);
  const spinningRef = useRef(false);
  const rotationRef = useRef(0);
  const pools = useRef(new Map<number, Track[]>());
  const shown = useRef(new Set<number>());

  // What is playing or queued is not a discovery.
  const excluded = useMemo(() => {
    const ids = new Set<number>();
    for (const item of state?.queue ?? []) ids.add(item.trackId);
    if (state?.current) ids.add(state.current.trackId);
    return ids;
  }, [state?.queue, state?.current]);

  /** A track not shown yet in this session; once a radio is exhausted, any of its tracks. */
  const pickFrom = useCallback(
    (pool: Track[]): Track | null => {
      const fresh = pool.filter((t) => !excluded.has(t.trackId) && !shown.current.has(t.trackId));
      const choice = randomOf(fresh.length > 0 ? fresh : pool);
      if (!choice) return null;
      shown.current.add(choice.trackId);
      return choice;
    },
    [excluded]
  );

  const loadPool = useCallback(async (radioId: number): Promise<Track[]> => {
    const cached = pools.current.get(radioId);
    if (cached) return cached;
    const tracks = await getJson<Track[]>(`/api/radio?id=${radioId}`);
    if (tracks.length > 0) pools.current.set(radioId, tracks);
    return tracks;
  }, []);

  const spin = useCallback(async () => {
    if (spinningRef.current) return;
    spinningRef.current = true;

    const index = Math.floor(Math.random() * WHEEL_SEGMENTS.length);
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const ms = reduced ? REDUCED_SPIN_MS : SPIN_MS;
    const from = rotationRef.current;
    const to = from - (from % 360) + (reduced ? 0 : TURNS) * 360 + restingAngle(index);
    rotationRef.current = to;

    setDurationMs(ms);
    setRotation(to);
    setSpinning(true);
    setLanded(null);
    setTrack(null);
    setFailed(false);

    // The tracks load while the wheel turns, so the answer is usually there when it stops.
    const pool = loadPool(WHEEL_SEGMENTS[index].radioId).catch((): Track[] => []);
    await sleep(ms);
    setLanded(index);
    const choice = pickFrom(await pool);
    setTrack(choice);
    setFailed(!choice);
    setSpinning(false);
    spinningRef.current = false;
  }, [loadPool, pickFrom]);

  /** Another track from the radio the wheel landed on, without spinning again. */
  const reroll = useCallback(() => {
    if (landed === null || spinningRef.current) return;
    const pool = pools.current.get(WHEEL_SEGMENTS[landed].radioId);
    if (pool) setTrack(pickFrom(pool));
  }, [landed, pickFrom]);

  return {
    segments: WHEEL_SEGMENTS,
    rotation,
    durationMs,
    spinning,
    landed,
    track,
    failed,
    spin,
    reroll,
  };
};
