import { config } from "../config.ts";
import { logger } from "../log.ts";
import type { QueueItem } from "../types.ts";
import type { StreamSource } from "./engine.ts";
import { AbortedError, runYtdlp, updateYtdlp, YtdlpError } from "./ytdlp.ts";

const log = logger("resolver");

export type ResolvedStream = StreamSource & {
  videoId: string;
  title: string;
  durationSec: number | null;
  /** When the signed URL stops working (epoch ms). */
  expiresAt: number;
};

export type ResolveOptions = {
  signal?: AbortSignal;
  /** Skip the cache and resolve again (a cached URL that mpv refused). */
  fresh?: boolean;
  /** Videos known not to work for this track. */
  exclude?: string[];
};

export interface Resolver {
  resolve(item: QueueItem, options?: ResolveOptions): Promise<ResolvedStream>;
  /** Start resolving in the background so the track starts instantly when its turn comes. */
  prefetch(item: QueueItem): void;
  invalidate(item: QueueItem): void;
  /**
   * Cancels the resolutions still running for any other track: a skipped track's search would
   * otherwise hold yt-dlp while the track being skipped to waits.
   */
  keepOnly(items: QueueItem[]): void;
}

/** A resolution, finished or not, and what is needed to hurry or cancel it. */
type Entry = {
  promise: Promise<ResolvedStream>;
  abort: AbortController;
  /** Someone is waiting to hear this track: its yt-dlp runs go first. */
  urgent: boolean;
  done: boolean;
};

/** How a resolution runs: cancelled by `signal`, ahead of the others while `urgent()`. */
type Run = { signal: AbortSignal; urgent: () => boolean };

type Candidate = { id: string; duration: number | null; title: string; live: boolean };

const SEARCH_RESULTS = 6;
// yt-dlp normally answers in 1-4 s but now and then a connection just stalls. Several short
// attempts beat one long wait: the retry usually succeeds in the time the stall would have taken.
// All scaled by YTDLP_TIMEOUT_SCALE for slow hosts.
const scaled = (ms: number[]) => ms.map((t) => t * config.ytdlp.timeoutScale);
const SEARCH_TIMEOUTS_MS = scaled([12_000, 20_000, 30_000]);
const EXTRACT_TIMEOUTS_MS = scaled([25_000, 40_000]);
// The very first extraction downloads and solves YouTube's player: up to a minute or two.
const COLD_EXTRACT_TIMEOUTS_MS = scaled([150_000]);
const MAX_ATTEMPTS = 3;
const CACHE_MAX = 8;
// A signed URL is valid for hours, but stop trusting it well before it expires.
const EXPIRY_MARGIN_MS = 10 * 60 * 1000;
const FALLBACK_TTL_MS = 30 * 60 * 1000;

const keyOf = (item: Pick<QueueItem, "artist" | "title">) =>
  `${item.artist}\u0000${item.title}`.toLowerCase();

/**
 * Picks the YouTube results worth trying, best first. The track's real duration (from the
 * metadata provider) filters out 10-hour loops, live streams and "full album" uploads, which
 * are what made the old `ytsearch1:` approach occasionally play the wrong thing.
 */
export function rankCandidates(candidates: Candidate[], expectedMs: number): Candidate[] {
  const playable = candidates.filter((c) => c.id && !c.live);
  if (expectedMs <= 0) return playable;

  const expected = expectedMs / 1000;
  const tolerance = Math.max(20, expected * 0.15);
  const close = playable.filter(
    (c) => c.duration !== null && Math.abs(c.duration - expected) <= tolerance
  );
  const unknown = playable.filter((c) => c.duration === null);
  const sane = playable.filter(
    (c) => c.duration !== null && !close.includes(c) && c.duration <= expected * 2 + 60
  );
  return [...close, ...unknown, ...sane];
}

export function parseCandidates(stdout: string): Candidate[] {
  const out: Candidate[] = [];
  for (const line of stdout.split("\n")) {
    if (!line.trim()) continue;
    try {
      const raw = JSON.parse(line) as {
        id?: string;
        duration?: number | null;
        live_status?: string | null;
        title?: string;
      };
      if (!raw.id) continue;
      out.push({
        id: raw.id,
        duration: typeof raw.duration === "number" ? raw.duration : null,
        title: raw.title ?? "",
        live: raw.live_status === "is_live" || raw.live_status === "is_upcoming",
      });
    } catch {
      // not a JSON line
    }
  }
  return out;
}

export function expiryOf(url: string): number {
  try {
    const expire = Number(new URL(url).searchParams.get("expire"));
    if (Number.isFinite(expire) && expire > 0) return expire * 1000;
  } catch {
    // fall through
  }
  return Date.now() + FALLBACK_TTL_MS + EXPIRY_MARGIN_MS;
}

/** Runs `attempt` with growing timeouts; only stalls (not real errors) are worth retrying. */
async function withTimeouts<T>(
  timeouts: number[],
  attempt: (timeoutMs: number) => Promise<T>
): Promise<T> {
  let last: unknown;
  for (const timeoutMs of timeouts) {
    try {
      return await attempt(timeoutMs);
    } catch (err) {
      last = err;
      const stalled =
        err instanceof YtdlpError && (err.code === "timeout" || err.code === "network");
      if (!stalled) throw err;
      log.warn(`attempt timed out after ${timeoutMs / 1000}s, retrying`);
    }
  }
  throw last;
}

export class YtdlpResolver implements Resolver {
  private cache = new Map<string, Entry>();
  /** True once an extraction has succeeded: the player is cached and extractions are fast. */
  private warm = false;

  async resolve(item: QueueItem, options: ResolveOptions = {}): Promise<ResolvedStream> {
    const key = keyOf(item);
    if (options.fresh) this.cache.delete(key);

    const entry = this.cache.get(key);
    if (entry && !options.exclude?.length) {
      // A prefetch still running: now someone is waiting for it.
      entry.urgent = true;
      const stream = await raceAbort(entry.promise, options.signal).catch((err) => {
        if (options.signal?.aborted) throw err;
        return null; // failed or cancelled: resolve again below
      });
      if (stream && stream.expiresAt - EXPIRY_MARGIN_MS > Date.now()) return stream;
      if (this.cache.get(key) === entry) this.cache.delete(key);
    }

    // Not tied to the caller's signal: one that gives up (a deadline) still warms the cache.
    // Only keepOnly cancels it, once the track is no longer current or next.
    const started = this.start(key, item, options.exclude ?? [], true);
    return raceAbort(started.promise, options.signal);
  }

  prefetch(item: QueueItem): void {
    const key = keyOf(item);
    if (this.cache.has(key)) return;
    log.info(`prefetching "${item.artist} - ${item.title}"`);
    this.start(key, item, [], false).promise.catch((err) => {
      if (!(err instanceof AbortedError))
        log.warn(`prefetch failed for "${item.title}":`, err instanceof Error ? err.message : err);
    });
  }

  invalidate(item: QueueItem): void {
    this.cache.delete(keyOf(item));
  }

  keepOnly(items: QueueItem[]): void {
    const kept = new Set(items.map(keyOf));
    for (const [key, entry] of this.cache) {
      if (entry.done || kept.has(key)) continue;
      log.info(`cancelled resolving "${key.replace("\u0000", " - ")}"`);
      entry.abort.abort();
      this.cache.delete(key);
    }
  }

  private start(key: string, item: QueueItem, exclude: string[], urgent: boolean): Entry {
    const abort = new AbortController();
    // `promise` is set right below: the run needs the entry to read `urgent`.
    const entry: Entry = { promise: Promise.resolve() as never, abort, urgent, done: false };
    entry.promise = this.resolveUncached(item, exclude, {
      signal: abort.signal,
      urgent: () => entry.urgent,
    });
    this.cache.set(key, entry);
    entry.promise.then(
      () => {
        entry.done = true;
      },
      () => {
        entry.done = true;
        // A failed resolution must not be served again from the cache.
        if (this.cache.get(key) === entry) this.cache.delete(key);
      }
    );
    while (this.cache.size > CACHE_MAX) {
      const oldest = this.cache.keys().next().value;
      if (oldest === undefined) break;
      this.cache.delete(oldest);
    }
    return entry;
  }

  private async resolveUncached(
    item: QueueItem,
    exclude: string[],
    run: Run
  ): Promise<ResolvedStream> {
    try {
      return await this.search(item, exclude, run);
    } catch (err) {
      // An extractor error usually means yt-dlp is stale: update once, then try again.
      if (
        err instanceof YtdlpError &&
        err.code === "extractor" &&
        (await updateYtdlp(err.message))
      ) {
        return this.search(item, exclude, run);
      }
      throw err;
    }
  }

  private async search(item: QueueItem, exclude: string[], run: Run): Promise<ResolvedStream> {
    const query = `${item.artist} ${item.title}`.trim();
    const started = Date.now();

    const stdout = await withTimeouts(SEARCH_TIMEOUTS_MS, (timeoutMs) =>
      runYtdlp(
        [
          "--flat-playlist",
          "--print",
          "%(.{id,duration,live_status,title})j",
          `ytsearch${SEARCH_RESULTS}:${query}`,
        ],
        { timeoutMs, ...run }
      )
    );
    const candidates = rankCandidates(parseCandidates(stdout), item.durationMs).filter(
      (c) => !exclude.includes(c.id)
    );
    if (candidates.length === 0) {
      throw new YtdlpError("not_found", `No YouTube result for "${query}"`);
    }

    let lastError: unknown;
    for (const candidate of candidates.slice(0, MAX_ATTEMPTS)) {
      try {
        const stream = await this.extract(candidate.id, run);
        log.info(`"${query}" -> ${candidate.id} "${candidate.title}" in ${Date.now() - started}ms`);
        return stream;
      } catch (err) {
        lastError = err;
        // Bot detection and timeouts hit every video alike: trying the next one is pointless.
        if (err instanceof YtdlpError && (err.code === "blocked" || err.code === "timeout"))
          throw err;
        if (err instanceof AbortedError) throw err;
        log.warn(`candidate ${candidate.id} failed:`, err instanceof Error ? err.message : err);
      }
    }
    throw lastError;
  }

  private async extract(videoId: string, run?: Run): Promise<ResolvedStream> {
    const timeouts = this.warm ? EXTRACT_TIMEOUTS_MS : COLD_EXTRACT_TIMEOUTS_MS;
    const stdout = await withTimeouts(timeouts, (timeoutMs) =>
      runYtdlp(
        [
          "-J",
          "--no-playlist",
          "--format",
          "bestaudio/best",
          `https://www.youtube.com/watch?v=${videoId}`,
        ],
        { timeoutMs, ...run }
      )
    );
    const info = JSON.parse(stdout) as {
      url?: string;
      title?: string;
      duration?: number;
      http_headers?: Record<string, string>;
    };
    if (!info.url) throw new YtdlpError("extractor", "yt-dlp returned no audio URL");
    this.warm = true;
    return {
      url: info.url,
      headers: info.http_headers ?? {},
      videoId,
      title: info.title ?? "",
      durationSec: typeof info.duration === "number" ? info.duration : null,
      expiresAt: expiryOf(info.url),
    };
  }

  /** Pays the one-time player download at boot instead of on the first track someone adds. */
  async warmup(): Promise<void> {
    const started = Date.now();
    try {
      await this.extract("dQw4w9WgXcQ");
      log.info(`warm-up done in ${Date.now() - started}ms`);
    } catch (err) {
      log.warn("warm-up failed:", err instanceof Error ? err.message : err);
    }
  }
}

function raceAbort<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return promise;
  if (signal.aborted) return Promise.reject(new AbortedError());
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(new AbortedError());
    signal.addEventListener("abort", onAbort, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener("abort", onAbort);
        resolve(value);
      },
      (err) => {
        signal.removeEventListener("abort", onAbort);
        reject(err);
      }
    );
  });
}
