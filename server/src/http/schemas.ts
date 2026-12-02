import { z } from "zod";

const text = (max: number) => z.string().trim().max(max);

export const newItemSchema = z.object({
  trackId: z.number().int().nonnegative(),
  title: text(300).min(1),
  artist: text(300).default(""),
  album: text(300).default(""),
  artwork: z.union([z.url().max(600), z.literal("")]).default(""),
  durationMs: z
    .number()
    .int()
    .min(0)
    .max(24 * 60 * 60 * 1000)
    .default(0),
});

export const addBodySchema = z.object({
  items: z.array(newItemSchema).min(1).max(200),
  /** `autofill` only succeeds when nothing is playing and the queue is empty. */
  mode: z.enum(["append", "autofill"]).default("append"),
});

export const reorderBodySchema = z.object({ ids: z.array(z.string().max(64)).max(1000) });

export const controlBodySchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("pause") }),
  z.object({ action: z.literal("resume") }),
  z.object({ action: z.literal("skip") }),
  z.object({ action: z.literal("back") }),
  z.object({ action: z.literal("dismiss-error") }),
  z.object({
    action: z.literal("seek"),
    value: z
      .number()
      .min(0)
      .max(24 * 60 * 60),
  }),
  z.object({ action: z.literal("volume"), value: z.number().min(0).max(100) }),
  z.object({ action: z.literal("mute"), value: z.boolean() }),
]);
