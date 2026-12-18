/** Routes of the mobile app. Every link in /m stays in /m. */
export const mobileHref = {
  home: "/m",
  search: "/m/search",
  queue: "/m/queue",
  history: "/m/history",
  spin: "/m/spin",
  artist: (artist: string) => `/m/artist/${encodeURIComponent(artist)}`,
  album: (album: string, artist: string) =>
    `/m/album/${encodeURIComponent(album)}/${encodeURIComponent(artist)}`,
  /** The desktop app, for a phone that wants it (see `proxy.ts`). */
  desktop: "/?view=desktop",
};

export const fmtRemaining = (positionMs: number, durationMs: number) => {
  const total = Math.max(0, Math.floor((durationMs - positionMs) / 1000));
  return `-${Math.floor(total / 60)}:${(total % 60).toString().padStart(2, "0")}`;
};

export const plural = (count: number, one: string, many: string) =>
  `${count} ${count > 1 ? many : one}`;
