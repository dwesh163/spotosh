import { createHash } from "node:crypto";
import { logger } from "../log.ts";

const log = logger("sponsorblock");

const API = "https://sponsor.ajay.app/api/skipSegments";
const CATEGORIES = ["sponsor", "intro", "selfpromo", "interaction", "preview", "music_offtopic"];
const TIMEOUT_MS = 4_000;

export type Segment = { start: number; end: number };

export interface SegmentSource {
  fetch(videoId: string, durationSec: number | null): Promise<Segment[]>;
}

type ApiVideo = { videoID: string; segments: Array<{ segment: [number, number] }> };

/**
 * Sorted, merged and sanity-checked: if the community data would cut most of a track, it is
 * far more likely to be mis-tagged than right, and silence is worse than an ad.
 */
export function normalizeSegments(raw: Segment[], durationSec: number | null): Segment[] {
  const sorted = raw
    .filter((s) => Number.isFinite(s.start) && Number.isFinite(s.end) && s.end - s.start >= 0.5)
    .sort((a, b) => a.start - b.start);

  const merged: Segment[] = [];
  for (const segment of sorted) {
    const last = merged.at(-1);
    if (last && segment.start <= last.end + 0.25) last.end = Math.max(last.end, segment.end);
    else merged.push({ ...segment });
  }

  if (durationSec) {
    const skipped = merged.reduce((sum, s) => sum + (s.end - s.start), 0);
    if (skipped > durationSec * 0.5) return [];
  }
  return merged;
}

export class SponsorBlock implements SegmentSource {
  async fetch(videoId: string, durationSec: number | null): Promise<Segment[]> {
    // The hash prefix keeps the exact video private: the API returns every video sharing it.
    const prefix = createHash("sha256").update(videoId).digest("hex").slice(0, 4);
    const url = `${API}/${prefix}?categories=${encodeURIComponent(JSON.stringify(CATEGORIES))}&actionTypes=${encodeURIComponent('["skip"]')}`;
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (res.status === 404) return [];
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const videos = (await res.json()) as ApiVideo[];
      const mine = videos.find((v) => v.videoID === videoId);
      const raw = (mine?.segments ?? []).map((s) => ({ start: s.segment[0], end: s.segment[1] }));
      return normalizeSegments(raw, durationSec);
    } catch (err) {
      log.warn(`segments unavailable for ${videoId}:`, err instanceof Error ? err.message : err);
      return [];
    }
  }
}
