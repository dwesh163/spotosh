import type { z } from "zod";
import { BadRequestError, ExpectedError } from "@/constants/errors";
import { logError } from "@/lib/log";

/**
 * What a server action returns. A thrown error loses its class (and, in production, its
 * message) on the way to the browser, so failures travel as data with a stable `code`.
 */
export type ActionResult<T = undefined> =
  | { ok: true; data: T }
  | { ok: false; code: string; message: string };

export async function run<T>(work: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    return { ok: true, data: await work() };
  } catch (error) {
    if (error instanceof ExpectedError) {
      // Internal details (URLs, upstream bodies) stay in the server log.
      if (error.code === "internal") logError("[action]", error.message);
      return {
        ok: false,
        code: error.code,
        message: error.code === "internal" ? "" : error.message,
      };
    }
    logError("[action] unexpected error:", error);
    return { ok: false, code: "unknown", message: "" };
  }
}

/** Server actions are public POST endpoints: never trust what the client says it sends. */
export function parseInput<S extends z.ZodType>(schema: S, input: unknown): z.infer<S> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    throw new BadRequestError(parsed.error.issues[0]?.message ?? "Invalid input");
  }
  return parsed.data;
}
