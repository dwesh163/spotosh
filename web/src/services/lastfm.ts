import { InternalServerError } from "@/constants/errors";
import { required } from "@/lib/utils";
import { deezer } from "@/services/deezer";
import type { Track } from "@/types/music";

const API_KEY = required("LASTFM_API_KEY");
const BASE = "https://ws.audioscrobbler.com/2.0/";
const TIMEOUT_MS = 8_000;
const PER_SEED = 8;
const TRACK_NOT_FOUND = 6;

type LastfmTrack = { name: string; artist: string | { name: string } };
type LastfmResponse = {
  error?: number;
  message?: string;
  similartracks?: { track?: LastfmTrack[] };
};

async function call(params: Record<string, string>): Promise<LastfmResponse> {
  const url = new URL(BASE);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  url.searchParams.set("api_key", API_KEY);
  url.searchParams.set("format", "json");
  try {
    const res = await fetch(url, {
      next: { revalidate: 300 },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    return (await res.json()) as LastfmResponse;
  } catch (error) {
    throw new InternalServerError(
      `last.fm failed: ${error instanceof Error ? error.message : error}`
    );
  }
}

export const lastfm = {
  /**
   * Tracks that sound like the given one. Last.fm only knows names, so each suggestion is
   * matched to a real Deezer track: that is what gives it an id, a cover and a true duration.
   */
  async similar(artist: string, track: string): Promise<Track[]> {
    const data = await call({ method: "track.getSimilar", artist, track, limit: String(PER_SEED) });
    if (data.error === TRACK_NOT_FOUND) return [];
    if (data.error) throw new InternalServerError(`last.fm error ${data.error}: ${data.message}`);

    const list = Array.isArray(data.similartracks?.track) ? data.similartracks.track : [];
    const suggestions = list.slice(0, PER_SEED).map((t) => ({
      artist: typeof t.artist === "string" ? t.artist : t.artist.name,
      title: t.name,
    }));

    let failures = 0;
    const matched = await Promise.all(
      suggestions.map((s) =>
        deezer.match(s.artist, s.title).catch(() => {
          failures++;
          return null;
        })
      )
    );
    if (suggestions.length > 0 && failures === suggestions.length) {
      throw new InternalServerError("deezer matching failed for every last.fm suggestion");
    }
    return matched.filter((t): t is Track => t !== null);
  },
};
