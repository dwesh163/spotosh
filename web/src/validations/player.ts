import { z } from "zod";
import { trackSchema } from "./track";

export const adderSchema = z.object({ name: z.string(), avatar: z.string() });

/** Someone just skipped or added a track (`activity` SSE event): for /display to announce. */
export const activitySchema = z.object({
  id: z.number(),
  kind: z.enum(["skip", "add"]),
  by: adderSchema.nullable(),
  title: z.string(),
  count: z.number(),
  at: z.number(),
});

export const queueItemSchema = trackSchema.extend({
  id: z.string(),
  addedAt: z.number(),
  /** Who queued it; null for a recommendation (or a server older than this field). */
  addedBy: adderSchema.nullable().default(null),
});

export const historyItemSchema = queueItemSchema.extend({ playedAt: z.number() });

export const playerErrorSchema = z.object({
  code: z.string(),
  message: z.string(),
  track: z.string().nullable(),
  at: z.number(),
});

/** The server's full snapshot, sent over SSE (`state`) and by GET /state. */
export const playerStateSchema = z.object({
  queue: z.array(queueItemSchema),
  current: queueItemSchema.nullable(),
  status: z.enum(["idle", "loading", "playing", "paused"]),
  paused: z.boolean(),
  buffering: z.boolean(),
  positionMs: z.number(),
  durationMs: z.number(),
  volume: z.number(),
  muted: z.boolean(),
  engineConnected: z.boolean(),
  listeners: z.number(),
  canGoBack: z.boolean(),
  error: playerErrorSchema.nullable(),
  recent: z.array(historyItemSchema),
});

/** The lightweight once-a-second SSE message while playing. */
export const progressSchema = z.object({
  status: z.enum(["idle", "loading", "playing", "paused"]),
  positionMs: z.number(),
  durationMs: z.number(),
});

export const controlSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("pause") }),
  z.object({ action: z.literal("resume") }),
  z.object({ action: z.literal("skip") }),
  z.object({ action: z.literal("back") }),
  z.object({ action: z.literal("dismiss-error") }),
  z.object({ action: z.literal("seek"), value: z.number().min(0) }),
  z.object({ action: z.literal("volume"), value: z.number().min(0).max(100) }),
  z.object({ action: z.literal("mute"), value: z.boolean() }),
]);

export const idSchema = z.string().min(1).max(64);
export const reorderSchema = z.array(idSchema).max(1000);

export const addResponseSchema = z.object({
  accepted: z.boolean(),
  added: z.array(queueItemSchema),
});
