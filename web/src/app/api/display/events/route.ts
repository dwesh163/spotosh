import { proxyEvents } from "@/lib/events";

// A live stream: never cached, never statically optimised.
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * The event stream of /display, which a kiosk shows without signing in: public on purpose. It is
 * read-only (the state holds tracks, never users), and every control still needs a session.
 */
export function GET(request: Request): Promise<Response> {
  return proxyEvents(request, "display");
}
