"use server";

import type { z } from "zod";
import { type ActionResult, parseInput, run } from "@/lib/action";
import { musicApi } from "@/lib/api";
import { controlSchema, playerStateSchema } from "@/validations/player";

export type ControlInput = z.input<typeof controlSchema>;

export async function control(input: ControlInput): Promise<ActionResult> {
  return run(async () => {
    const body = parseInput(controlSchema, input);
    await musicApi("/controls", { method: "POST", body, schema: playerStateSchema });
    return undefined;
  });
}
