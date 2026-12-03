import type { NextRequest } from "next/server";
import type { z } from "zod";
import { ExpectedError, UnauthorizedError } from "@/constants/errors";
import { getUser } from "@/lib/auth/server";
import { log, logError } from "@/lib/log";

const STATUS: Record<string, number> = {
  unauthorized: 401,
  notFound: 404,
  badRequest: 400,
  internal: 502,
};

/**
 * A read-only JSON endpoint: checks the session itself (the proxy is only a first gate),
 * validates the query, logs, and turns failures into a status code instead of an empty list.
 * Reads live here rather than in server actions because actions run one at a time per
 * browser: a slow search must never queue up behind the play/pause button.
 */
export function route<S extends z.ZodType>(
  schema: S,
  handler: (query: z.infer<S>) => Promise<unknown>
) {
  return async (req: NextRequest): Promise<Response> => {
    const started = Date.now();
    const { pathname, search } = req.nextUrl;
    let user = "unknown";
    try {
      user = await getUser();
      const parsed = schema.safeParse(Object.fromEntries(req.nextUrl.searchParams));
      if (!parsed.success) {
        return Response.json(
          { error: { code: "badRequest", message: "Invalid query" } },
          { status: 400 }
        );
      }
      const data = await handler(parsed.data);
      log(`[api] ${user} GET ${pathname}${search} 200 ${Date.now() - started}ms`);
      return Response.json(data);
    } catch (error) {
      const code = error instanceof ExpectedError ? error.code : "unknown";
      const status = error instanceof UnauthorizedError ? 401 : (STATUS[code] ?? 500);
      logError(`[api] ${user} GET ${pathname}${search} ${status} ${Date.now() - started}ms`, error);
      return Response.json({ error: { code, message: "" } }, { status });
    }
  };
}
