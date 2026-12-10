import { ZodError } from "zod";
import { config } from "../config.ts";
import { logger } from "../log.ts";
import { EngineUnavailableError, type Player, QueueFullError } from "../player/player.ts";
import type { Adder } from "../types.ts";
import type { EventHub } from "./events.ts";
import { addBodySchema, controlBodySchema, reorderBodySchema } from "./schemas.ts";

const log = logger("http");

class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string
  ) {
    super(message);
  }
}

/**
 * Who the signed-in user is to others, set by the web app next to `X-User` (an email, never
 * shown): `X-User-Name` and `X-User-Avatar`. Null without a readable name.
 */
function adder(req: Request): Adder | null {
  const header = (name: string) => {
    try {
      return decodeURIComponent(req.headers.get(name) ?? "").trim();
    } catch {
      return "";
    }
  };
  const name = header("x-user-name").slice(0, 100);
  if (!name) return null;
  // Shown as an <img> on every screen, the public display included: https only.
  const avatar = header("x-user-avatar");
  const safe =
    avatar.length <= 600 && URL.canParse(avatar) && new URL(avatar).protocol === "https:";
  return { name, avatar: safe ? avatar : "" };
}

type Context = { req: Request; url: URL; user: string; params: Record<string, string> };
type Handler = (ctx: Context) => Response | Promise<Response>;
type Route = { method: string; pattern: URLPattern; handler: Handler };

const json = (body: unknown, status = 200) => Response.json(body, { status });

async function readJson(req: Request): Promise<unknown> {
  try {
    return await req.json();
  } catch {
    throw new HttpError(400, "invalid_json", "The request body is not valid JSON");
  }
}

export function createApp(player: Player, hub: EventHub, bootedAt: number) {
  const routes: Route[] = [];
  const route = (method: string, path: string, handler: Handler) =>
    routes.push({ method, pattern: new URLPattern({ pathname: path }), handler });

  // 200 as long as the process answers; the audio engine's state is reported, not enforced, so
  // a missing sound card never keeps the web app from starting and showing what is wrong.
  route("GET", "/health", () =>
    json({
      ok: true,
      engineConnected: player.snapshot().engineConnected,
      uptimeSec: Math.round((Date.now() - bootedAt) / 1000),
    })
  );

  route("GET", "/state", () => json(player.snapshot()));

  route("GET", "/history", () => json(player.getHistory()));

  route("DELETE", "/history/:id", ({ user, params }) => {
    const removed = player.removeFromHistory(params.id ?? "");
    if (!removed) throw new HttpError(404, "not_found", "No such history entry");
    log.info(`${user} removed "${removed.title}" from history`);
    return json({ ok: true });
  });

  route("POST", "/queue", async ({ req, user }) => {
    const body = addBodySchema.parse(await readJson(req));
    // A recommendation filled in on its own was not chosen by the tab that happened to ask.
    const addedBy = body.mode === "autofill" ? null : adder(req);
    const added = player.add(body.items, body.mode, addedBy);
    if (added === null) return json({ accepted: false, added: [] });
    log.info(`${user} queued ${added.map((i) => `"${i.title}"`).join(", ")}`);
    if (body.mode === "append" && added[0]) {
      hub.announce({ kind: "add", by: addedBy, title: added[0].title, count: added.length });
    }
    return json({ accepted: true, added }, 201);
  });

  route("PATCH", "/queue/reorder", async ({ req, user }) => {
    const { ids } = reorderBodySchema.parse(await readJson(req));
    player.reorder(ids);
    log.info(`${user} reordered the queue`);
    return json({ ok: true });
  });

  route("DELETE", "/queue/:id", ({ user, params }) => {
    if (!player.remove(params.id ?? "")) {
      throw new HttpError(404, "not_found", "That track is no longer in the queue");
    }
    log.info(`${user} removed ${params.id} from the queue`);
    return new Response(null, { status: 204 });
  });

  route("POST", "/controls", async ({ req, user }) => {
    const body = controlBodySchema.parse(await readJson(req));
    log.info(`${user} ${body.action}${"value" in body ? ` ${body.value}` : ""}`);
    switch (body.action) {
      case "pause":
        await player.pause();
        break;
      case "resume":
        await player.resume();
        break;
      case "skip": {
        const skipped = player.snapshot().current;
        player.skip();
        if (skipped) hub.announce({ kind: "skip", by: adder(req), title: skipped.title, count: 1 });
        break;
      }
      case "back":
        await player.back();
        break;
      case "seek":
        await player.seek(body.value);
        break;
      case "volume":
        await player.setVolume(body.value);
        break;
      case "mute":
        await player.setMuted(body.value);
        break;
      case "dismiss-error":
        player.dismissError();
        break;
    }
    return json(player.snapshot());
  });

  route("GET", "/events", ({ req, user }) => {
    let disconnect: (() => void) | null = null;
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        disconnect = hub.connect(user, controller);
        req.signal.addEventListener("abort", () => disconnect?.(), { once: true });
      },
      cancel() {
        disconnect?.();
      },
    });
    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
        "X-Accel-Buffering": "no",
      },
    });
  });

  function handleError(err: unknown, user: string, req: Request): Response {
    if (err instanceof HttpError) {
      return json({ error: { code: err.code, message: err.message } }, err.status);
    }
    if (err instanceof ZodError) {
      const message = err.issues
        .map((i) => `${i.path.join(".") || "body"}: ${i.message}`)
        .join("; ");
      return json({ error: { code: "invalid_request", message } }, 400);
    }
    if (err instanceof QueueFullError) {
      return json({ error: { code: "queue_full", message: err.message } }, 429);
    }
    if (err instanceof EngineUnavailableError) {
      return json({ error: { code: "engine_unavailable", message: err.message } }, 503);
    }
    log.error(`${user} ${req.method} ${new URL(req.url).pathname} threw:`, err);
    return json({ error: { code: "internal", message: "Internal server error" } }, 500);
  }

  return {
    port: config.port,
    // SSE connections stay idle between events; Bun's default 10 s idle timeout would cut them.
    idleTimeout: 255,
    async fetch(req: Request, server: { timeout(req: Request, seconds: number): void }) {
      const started = Date.now();
      const url = new URL(req.url);
      let user = "anonymous";
      try {
        // Set by the web app from the signed-in session; the port is not exposed publicly.
        user = decodeURIComponent(req.headers.get("x-user") ?? "") || "anonymous";
      } catch {
        user = "invalid-user-header";
      }

      let response: Response;
      try {
        const match = routes.find((r) => r.method === req.method && r.pattern.test(url));
        if (!match)
          throw new HttpError(404, "not_found", `No route for ${req.method} ${url.pathname}`);
        if (url.pathname === "/events") server.timeout(req, 0);
        const params = match.pattern.exec(url)?.pathname.groups ?? {};
        response = await match.handler({
          req,
          url,
          user,
          params: params as Record<string, string>,
        });
      } catch (err) {
        response = handleError(err, user, req);
      }

      if (url.pathname !== "/events" && url.pathname !== "/health") {
        log.info(
          `${req.method} ${url.pathname} ${response.status} ${Date.now() - started}ms (${user})`
        );
      }
      return response;
    },
  };
}
