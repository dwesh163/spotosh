import { createHash, timingSafeEqual } from "node:crypto";
import NextAuth from "next-auth";
import GitHub from "next-auth/providers/github";
import { UnauthorizedError } from "@/constants/errors";
import { required } from "@/lib/utils";

// Comma-separated GitHub logins. Unset means anyone with a GitHub account may sign in.
const ALLOWED_USERNAMES = (process.env.ALLOWED_USERNAMES ?? "")
  .split(",")
  .map((name) => name.trim().toLowerCase())
  .filter(Boolean);

export const { handlers, signIn, signOut, auth } = NextAuth({
  providers: [
    GitHub({
      clientId: required("AUTH_GITHUB_ID"),
      clientSecret: required("AUTH_GITHUB_SECRET"),
    }),
  ],
  secret: required("AUTH_SECRET"),
  session: { strategy: "jwt" },
  trustHost: true,
  // A refused sign-in lands back on /login, which explains why (?error=AccessDenied).
  pages: { signIn: "/login", error: "/login" },
  callbacks: {
    signIn({ profile }) {
      if (ALLOWED_USERNAMES.length === 0) return true;
      const login = typeof profile?.login === "string" ? profile.login.toLowerCase() : "";
      return ALLOWED_USERNAMES.includes(login);
    },
  },
});

/** The signed-in user's identity, or throws. Every server action and route goes through this. */
export async function getUser(): Promise<string> {
  return (await getIdentity()).user;
}

/**
 * `user` identifies (an email when GitHub gives one: never shown to others); `name` and `avatar`
 * are what others see, such as who added a track: the GitHub name (or login) and picture.
 */
export async function getIdentity(): Promise<{ user: string; name: string; avatar: string }> {
  const session = await auth();
  const user = session?.user?.email ?? session?.user?.name;
  if (!user) throw new UnauthorizedError();
  return { user, name: session?.user?.name ?? "", avatar: session?.user?.image ?? "" };
}

// The secret in the kiosk's URL (`/display?key=...`), which lets it control playback without a
// session. Unset means no kiosk access: every control then needs a session.
const DISPLAY_KEY = process.env.DISPLAY_KEY ?? "";

/** The identity the music server sees for controls sent by the kiosk. */
export const DISPLAY_USER = "display";

/** Whether `key` is the kiosk's key, compared in constant time. */
export function isDisplayKey(key: unknown): boolean {
  if (!DISPLAY_KEY || typeof key !== "string" || !key) return false;
  const digest = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(digest(key), digest(DISPLAY_KEY));
}
