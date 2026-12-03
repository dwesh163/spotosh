"use server";

import type { z } from "zod";
import { type ActionResult, parseInput, run } from "@/lib/action";
import { musicApi } from "@/lib/api";
import { addResponseSchema, idSchema, reorderSchema } from "@/validations/player";
import { addTracksSchema } from "@/validations/track";

export type AddTracksInput = z.input<typeof addTracksSchema>;

/** `accepted` is false only for an `autofill` that lost the race to another tab. */
export async function addTracks(
  input: AddTracksInput
): Promise<ActionResult<{ accepted: boolean; added: number }>> {
  return run(async () => {
    const { tracks, mode } = parseInput(addTracksSchema, input);
    const res = await musicApi("/queue", {
      method: "POST",
      body: { items: tracks, mode },
      schema: addResponseSchema,
    });
    return { accepted: res.accepted, added: res.added.length };
  });
}

export async function removeFromQueue(id: string): Promise<ActionResult> {
  return run(async () => {
    await musicApi(`/queue/${encodeURIComponent(parseInput(idSchema, id))}`, { method: "DELETE" });
    return undefined;
  });
}

export async function reorderQueue(ids: string[]): Promise<ActionResult> {
  return run(async () => {
    await musicApi("/queue/reorder", {
      method: "PATCH",
      body: { ids: parseInput(reorderSchema, ids) },
    });
    return undefined;
  });
}
