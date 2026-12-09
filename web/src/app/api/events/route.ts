import { getUser } from "@/lib/auth/server";
import { proxyEvents } from "@/lib/events";

// A live stream: never cached, never statically optimised.
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request): Promise<Response> {
  let user: string;
  try {
    user = await getUser();
  } catch {
    return new Response("Unauthorized", { status: 401 });
  }
  return proxyEvents(request, user);
}
