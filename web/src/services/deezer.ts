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
      const body = (await res.json()) as { data?: unknown; error?: { message?: string } };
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

  /** The Deezer track that best matches a title/artist pair (used to resolve Last.fm results). */
  async match(artist: string, title: string): Promise<Track | null> {
    const clean = (value: string) => value.replaceAll('"', " ");
    const exact = await call(
      "/search",
      { q: `artist:"${clean(artist)}" track:"${clean(title)}"`, limit: "1" },
      3600
    );
    const hit = parseTracks(exact.data)[0];
    if (hit) return hit;
    const loose = await call("/search", { q: `${artist} ${title}`, limit: "1" }, 3600);
    return parseTracks(loose.data)[0] ?? null;
  },
};
