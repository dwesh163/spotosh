import { type NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth/server";

/**
 * First gate only: every page, route and action re-checks the session itself (see
 * `getUser()`), so a gap in this matcher is never the only thing standing in the way.
 */
// Phones get the mobile app (/m); tablets and computers keep this one. `?view=desktop` (a link in
// the mobile settings) opts a phone out, and opening /m again opts it back in.
const PHONE = /iPhone|iPod|Android.+Mobile|Windows Phone|Mobile.+Firefox/i;
const VIEW_COOKIE = "spotosh-view";
const YEAR_SEC = 365 * 24 * 60 * 60;

function chooseVersion(req: NextRequest): NextResponse {
  const { pathname, searchParams } = req.nextUrl;

  if (pathname === "/m" && req.cookies.has(VIEW_COOKIE)) {
    const res = NextResponse.next();
    res.cookies.delete(VIEW_COOKIE);
    return res;
  }
  if (pathname !== "/") return NextResponse.next();

  if (searchParams.get("view") === "desktop") {
    const res = NextResponse.redirect(new URL("/", req.url));
    res.cookies.set(VIEW_COOKIE, "desktop", { path: "/", maxAge: YEAR_SEC, sameSite: "lax" });
    return res;
  }
  const optedOut = req.cookies.get(VIEW_COOKIE)?.value === "desktop";
  if (!optedOut && PHONE.test(req.headers.get("user-agent") ?? "")) {
    return NextResponse.redirect(new URL("/m", req.url));
  }
  return NextResponse.next();
}

export default auth((req) => {
  if (req.auth) return chooseVersion(req);

  if (req.nextUrl.pathname.startsWith("/api/")) {
    return NextResponse.json({ error: { code: "unauthorized" } }, { status: 401 });
  }
  const login = new URL("/login", req.url);
  login.searchParams.set("callbackUrl", req.url);
  return NextResponse.redirect(login);
});

export const config = {
  // Everything except the login page, NextAuth's own routes, the public /display page and its
  // read-only event stream, and Next's static assets. Note there is no blanket "paths with a dot"
  // exclusion: `/artist/Mr.Oizo` is a page, not a file. The web manifest is public too: browsers
  // fetch it without cookies, so behind the login it would never install the mobile app.
  matcher: [
    "/((?!api/auth|api/display/|display$|login$|login/|_next/static|_next/image|favicon\\.ico$|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|txt|woff2?|webmanifest)$).*)",
  ],
};
