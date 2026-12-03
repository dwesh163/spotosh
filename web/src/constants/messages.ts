/** What the user reads for each stable error code. `rules.*` carry their own message. */
const MESSAGES: Record<string, string> = {
  unauthorized: "Your session has expired. Sign in again.",
  notFound: "That item no longer exists.",
  badRequest: "That request was not valid.",
  internal: "The music server did not respond. Try again in a moment.",
  unknown: "Something went wrong.",
};

export function messageFor(code: string, message?: string): string {
  if (code.startsWith("rules.") || code === "badRequest" || code === "notFound") {
    return message || MESSAGES[code] || MESSAGES.unknown;
  }
  return MESSAGES[code] ?? MESSAGES.unknown;
}
