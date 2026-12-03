import { getUser } from "@/lib/auth/server";
import { log, logError } from "@/lib/log";
import { required } from "@/lib/utils";

// A live stream: never cached, never statically optimised.
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MUSIC_SERVER_URL = required("MUSIC_SERVER_URL");
const CONNECT_TIMEOUT_MS = 8_000;

/**
 * Pipes the music server's event stream to the browser. A server action cannot do this: it is
 * a single request/response call and cannot push updates over time.
 */
export async function GET(request: Request): Promise<Response> {
  let user: string;
  try {
    user = await getUser();
  } catch {
    return new Response("Unauthorized", { status: 401 });
  }

  // Only the wait for the first byte is bounded: the stream itself lives as long as the tab.
  const connect = new AbortController();
  const timer = setTimeout(() => connect.abort(), CONNECT_TIMEOUT_MS);
  const onClientGone = () => connect.abort();
  request.signal.addEventListener("abort", onClientGone, { once: true });

  try {
    const upstream = await fetch(`${MUSIC_SERVER_URL}/events`, {
      headers: { Accept: "text/event-stream", "X-User": encodeURIComponent(user) },
      cache: "no-store",
      signal: connect.signal,
    });
    clearTimeout(timer);
    if (!upstream.ok || !upstream.body) {
      logError(`[events] ${user}: music server answered ${upstream.status}`);
      return new Response("Music server unavailable", { status: 502 });
    }
    log(`[events] ${user} stream opened`);
    return new Response(upstream.body, {
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
        "X-Accel-Buffering": "no",
      },
    });
  } catch (error) {
    clearTimeout(timer);
    if (!request.signal.aborted) {
      logError(`[events] ${user}: cannot reach the music server:`, error);
    }
    return new Response("Music server unavailable", { status: 502 });
  }
}
