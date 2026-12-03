import type { z } from "zod";
import type {
  historyItemSchema,
  playerErrorSchema,
  playerStateSchema,
  progressSchema,
  queueItemSchema,
} from "@/validations/player";
import type { trackSchema } from "@/validations/track";

export type Track = z.infer<typeof trackSchema>;
export type QueueItem = z.infer<typeof queueItemSchema>;
export type HistoryItem = z.infer<typeof historyItemSchema>;
export type PlayerError = z.infer<typeof playerErrorSchema>;
export type PlayerState = z.infer<typeof playerStateSchema>;
export type Progress = z.infer<typeof progressSchema>;

export type GenrePreset = {
  label: string;
  genreId?: number;
  playlistId?: number;
};

export type WheelSegment = {
  label: string;
  radioId: number;
};

export type MobileTab = "player" | "queue";
