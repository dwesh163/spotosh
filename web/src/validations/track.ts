import { z } from "zod";

/** A track as the app moves it around: from Deezer, to the queue, back from the server. */
export const trackSchema = z.object({
  trackId: z.number().int().nonnegative(),
  title: z.string().min(1).max(300),
  artist: z.string().max(300),
  album: z.string().max(300),
  artwork: z.string().max(600),
  durationMs: z.number().int().min(0),
});

export const addTracksSchema = z.object({
  tracks: z.array(trackSchema).min(1).max(200),
  /** `autofill` only succeeds when nothing is playing and the queue is empty. */
  mode: z.enum(["append", "autofill"]).default("append"),
});

export const searchQuerySchema = z.object({ q: z.string().trim().min(1).max(200) });
export const similarQuerySchema = z.object({
  artist: z.string().trim().min(1).max(200),
  track: z.string().trim().min(1).max(200),
});
export const idQuerySchema = z.object({ id: z.coerce.number().int().positive() });
