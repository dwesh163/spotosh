import { z } from "zod";
import { InternalServerError } from "@/constants/errors";
import type { Track } from "@/types/music";

const BASE = "https://api.deezer.com";
const TIMEOUT_MS = 8_000;

const deezerTrackSchema = z.object({
  id: z.number(),
  title: z.string().min(1),
  duration: z.number().optional(),
  artist: z.object({ name: z.string() }),
  album: z.object({ title: z.string(), cover_big: z.string().optional() }).optional(),
});
type DeezerTrack = z.infer<typeof deezerTrackSchema>;
const seedSchema = z.object({
  artist: z.object({ id: z.number() }),
  album: z.object({ title: z.string() }).optional(),
});
// Deezer's "no data" (DataException 800): the resource exists but has nothing, e.g. the radio
// of a small artist. That is an empty result, not an outage.
const NO_DATA = 800;
const MAX_PER_ARTIST = 3;
type Album = { title: string; cover: string };

const toTrack = (t: DeezerTrack, fallback?: Album): Track => ({
  trackId: t.id,
  title: t.title,
  artist: t.artist.name,
  album: t.album?.title ?? fallback?.title ?? "",
  artwork: t.album?.cover_big ?? fallback?.cover ?? "",
  durationMs: Math.round((t.duration ?? 0) * 1000),
});

// One bad item must not hide the other nineteen.
function parseTracks(list: unknown, fallback?: Album): Track[] {
  if (!Array.isArray(list)) return [];
  return list.flatMap((item) => {
    const parsed = deezerTrackSchema.safeParse(item);
    return parsed.success ? [toTrack(parsed.data, fallback)] : [];
  });
}

/** GET with a timeout and one retry. Failures throw: an empty list must mean "nothing found". */
async function call(
  path: string,
  params: Record<string, string> = {},
  revalidate = 300
): Promise<{ data?: unknown }> {
  const url = new URL(`${BASE}${path}`);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);

  let last: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(url, {
        next: { revalidate },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const body = (await res.json()) as {
        data?: unknown;
        error?: { message?: string; code?: number };
      };
      if (body.error?.code === NO_DATA) return { data: [] };
      if (body.error) throw new Error(body.error.message ?? "Deezer returned an error");
      return body;
    } catch (error) {
      last = error;
    }
  }
  throw new InternalServerError(
    `deezer ${path} failed: ${last instanceof Error ? last.message : last}`
  );
}

const firstId = (body: { data?: unknown }): number | undefined => {
  const first = Array.isArray(body.data)
    ? (body.data[0] as { id?: unknown } | undefined)
    : undefined;
  return typeof first?.id === "number" ? first.id : undefined;
};

export const deezer = {
  async search(q: string): Promise<Track[]> {
    const body = await call("/search", { q, limit: "20", order: "RANKING" }, 60);
    return parseTracks(body.data).slice(0, 12);
  },

  async genreTracks(genreId: number): Promise<Track[]> {
    return parseTracks((await call(`/chart/${genreId}/tracks`, { limit: "25" })).data);
  },

  async playlistTracks(playlistId: number): Promise<Track[]> {
    return parseTracks((await call(`/playlist/${playlistId}/tracks`, { limit: "50" })).data);
  },

  /** A themed Deezer radio (a genre or a mood): up to 100 tracks, shuffled by Deezer. */
  async radioTracks(radioId: number): Promise<Track[]> {
    return parseTracks((await call(`/radio/${radioId}/tracks`, { limit: "100" }, 3_600)).data);
  },

  async artistTracks(artist: string): Promise<Track[]> {
    const artistId = firstId(await call("/search/artist", { q: artist, limit: "1" }));
    if (artistId === undefined) return [];
    return parseTracks((await call(`/artist/${artistId}/top`, { limit: "20" })).data);
  },

  async albumTracks(album: string, artist: string): Promise<Track[]> {
    const found = await call("/search/album", { q: `${artist} ${album}`, limit: "1" });
    const hit = Array.isArray(found.data)
      ? (found.data[0] as { id?: number; title?: string; cover_big?: string } | undefined)
      : undefined;
    if (!hit?.id) return [];
    const fallback = { title: hit.title ?? album, cover: hit.cover_big ?? "" };
    return parseTracks((await call(`/album/${hit.id}/tracks`)).data, fallback);
  },

  /**
   * Tracks that sound like the given one: Deezer's radio for its artist, which mixes the artist
   * with related ones. Small artists have no radio, so they fall back to a search on the album
   * title, which finds tracks of the same style. Capped per artist so suggestions are not just
   * the seed's discography.
   */
  async similar(trackId: number): Promise<Track[]> {
    const seed = seedSchema.safeParse(await call(`/track/${trackId}`, {}, 86_400));
    if (!seed.success) return [];
    let radio = parseTracks(
      (await call(`/artist/${seed.data.artist.id}/radio`, { limit: "25" })).data
    );
    const album = seed.data.album?.title;
    if (radio.length === 0 && album) {
      radio = parseTracks((await call("/search", { q: album, limit: "40" })).data);
    }
    const perArtist = new Map<string, number>();
    return radio.filter((track) => {
      if (track.trackId === trackId) return false;
      const count = perArtist.get(track.artist) ?? 0;
      perArtist.set(track.artist, count + 1);
      return count < MAX_PER_ARTIST;
    });
  },
};
