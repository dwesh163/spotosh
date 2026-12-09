import { NextResponse } from "next/server";
import { auth } from "@/lib/auth/server";

/**
 * First gate only: every page, route and action re-checks the session itself (see
 * `getUser()`), so a gap in this matcher is never the only thing standing in the way.
 */
export default auth((req) => {
  if (req.auth) return NextResponse.next();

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
  // exclusion: `/artist/Mr.Oizo` is a page, not a file.
  matcher: [
    "/((?!api/auth|api/display/|display$|login$|login/|_next/static|_next/image|favicon\\.ico$|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|txt|woff2?)$).*)",
  ],
};
