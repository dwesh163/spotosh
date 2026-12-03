"use server";

import { type ActionResult, parseInput, run } from "@/lib/action";
import { musicApi } from "@/lib/api";
import { idSchema } from "@/validations/player";

export async function removeFromHistory(id: string): Promise<ActionResult> {
  return run(async () => {
    await musicApi(`/history/${encodeURIComponent(parseInput(idSchema, id))}`, {
      method: "DELETE",
    });
    return undefined;
  });
}
