import type { z } from "zod";
import { BadRequestError, InternalServerError, NotFoundError, RuleError } from "@/constants/errors";
import { getIdentity } from "@/lib/auth/server";
import { logError } from "@/lib/log";
import { required } from "@/lib/utils";

const MUSIC_SERVER_URL = required("MUSIC_SERVER_URL");
const TIMEOUT_MS = 8_000;

type Options<S extends z.ZodType | undefined> = {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  body?: unknown;
  /** Parsed against the response; omit for endpoints with no body. */
  schema?: S;
  signal?: AbortSignal;
  /** Acts as this identity instead of the signed-in user: only for a caller already checked. */
  as?: string;
};

type ServerError = { error?: { code?: string; message?: string } };

/**
 * The one way the web app talks to the music server: always as the signed-in user, always
 * with a timeout, and every failure becomes a typed error instead of a silent no-op.
 */
export async function musicApi<S extends z.ZodType | undefined = undefined>(
  path: string,
  { method = "GET", body, schema, signal, as }: Options<S> = {}
): Promise<S extends z.ZodType ? z.infer<S> : undefined> {
  // The kiosk (`as`) has no session, so no name or picture for others to see.
  const { user, name, avatar } = as ? { user: as, name: "", avatar: "" } : await getIdentity();

  let res: Response;
  try {
    res = await fetch(`${MUSIC_SERVER_URL}${path}`, {
      method,
      cache: "no-store",
      headers: {
        "X-User": encodeURIComponent(user),
        ...(name ? { "X-User-Name": encodeURIComponent(name) } : {}),
        ...(avatar ? { "X-User-Avatar": encodeURIComponent(avatar) } : {}),
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: signal ?? AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (err) {
    throw new InternalServerError(
      `music server unreachable (${method} ${path}): ${err instanceof Error ? err.message : err}`
    );
  }

  if (!res.ok) throw await toError(res, method, path);
  if (!schema || res.status === 204) return undefined as never;

  const parsed = schema.safeParse(await res.json());
  if (!parsed.success) {
    logError(`[api] unexpected response from ${method} ${path}:`, parsed.error.message);
    throw new InternalServerError(`unexpected response from ${method} ${path}`);
  }
  return parsed.data as never;
}

async function toError(res: Response, method: string, path: string) {
  const payload = (await res.json().catch(() => ({}))) as ServerError;
  const code = payload.error?.code ?? "";
  const message = payload.error?.message ?? `HTTP ${res.status}`;

  if (res.status === 400) return new BadRequestError(message);
  if (res.status === 404) return new NotFoundError(message);
  if (res.status === 429 || code === "engine_unavailable") return new RuleError(code, message);
  return new InternalServerError(`${method} ${path} -> ${res.status} ${message}`);
}
