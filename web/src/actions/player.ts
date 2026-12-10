"use server";

import type { z } from "zod";
import { type ActionResult, parseInput, run } from "@/lib/action";
import { musicApi } from "@/lib/api";
import { DISPLAY_USER, isDisplayKey } from "@/lib/auth/server";
import { controlSchema, playerStateSchema } from "@/validations/player";

export type ControlInput = z.input<typeof controlSchema>;

/**
 * `displayKey` is the kiosk's key from its URL: with the right one, the control is sent without a
 * session, as the display. Without it, the signed-in user is required as everywhere else.
 */
export async function control(input: ControlInput, displayKey?: string): Promise<ActionResult> {
  return run(async () => {
    const body = parseInput(controlSchema, input);
    const as = isDisplayKey(displayKey) ? DISPLAY_USER : undefined;
    await musicApi("/controls", { method: "POST", body, schema: playerStateSchema, as });
    return undefined;
  });
}
