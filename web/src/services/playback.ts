import { z } from "zod";
import { musicApi } from "@/lib/api";
import { historyItemSchema, playerStateSchema } from "@/validations/player";

/** Reads from the music server. Anything that changes it lives in `src/actions/`. */
export const playback = {
  state: () => musicApi("/state", { schema: playerStateSchema }),
  history: () => musicApi("/history", { schema: z.array(historyItemSchema) }),
};
