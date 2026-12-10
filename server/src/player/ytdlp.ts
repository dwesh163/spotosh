import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import { config } from "../config.ts";
import { logger } from "../log.ts";
import type { ErrorCode } from "../types.ts";

const log = logger("yt-dlp");

export class YtdlpError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string
  ) {
    super(message);
    this.name = "YtdlpError";
  }
}

export class AbortedError extends Error {
  constructor() {
    super("aborted");
    this.name = "AbortedError";
  }
}

/** Turns yt-dlp's stderr into a stable code the UI can explain. */
export function classify(stderr: string): { code: ErrorCode; message: string } {
  const text = stderr.trim();
  const last = text.split("\n").filter(Boolean).at(-1) ?? "yt-dlp failed";
  const short = last.replace(/^ERROR:\s*(\[[^\]]+\]\s*)?/, "").slice(0, 220);

  if (/not a bot|confirm you.?re not a bot|sign in to confirm/i.test(text)) {
    return {
      code: "blocked",
      message: "YouTube is asking this server to prove it is not a bot (see YTDLP_COOKIES_FILE)",
    };
  }
  if (
    /video unavailable|private video|has been removed|not available in your country|this video is not available|age.restricted|members.only|copyright/i.test(
      text
    )
  ) {
    return { code: "unavailable", message: short };
  }
  if (
    /timed out|temporary failure in name resolution|network is unreachable|connection (reset|refused|aborted)|name or service not known|getaddrinfo|unable to download (webpage|api)/i.test(
      text
    )
  ) {
    return { code: "network", message: `Network problem reaching YouTube: ${short}` };
  }
  return { code: "extractor", message: short };
}

type Waiter = { wake: () => void; urgent: () => boolean };

/**
 * Limits how many yt-dlp run at once. A free slot goes to the first urgent waiter (the track
 * someone is waiting to hear), then to the others in order. `urgent` is asked at that moment,
 * not when queuing: a prefetch becomes urgent when its track starts playing.
 */
export class Semaphore {
  private waiting: Waiter[] = [];
  private free: number;
  constructor(size: number) {
    this.free = size;
  }
  async acquire(signal?: AbortSignal, urgent: () => boolean = () => false): Promise<() => void> {
    if (signal?.aborted) throw new AbortedError();
    if (this.free > 0) {
      this.free--;
      return () => this.release();
    }
    await new Promise<void>((resolve, reject) => {
      const waiter: Waiter = {
        wake: () => {
          signal?.removeEventListener("abort", onAbort);
          resolve();
        },
        urgent,
      };
      const onAbort = () => {
        this.waiting = this.waiting.filter((w) => w !== waiter);
        reject(new AbortedError());
      };
      signal?.addEventListener("abort", onAbort, { once: true });
      this.waiting.push(waiter);
    });
    return () => this.release();
  }
  private release() {
    const index = Math.max(
      0,
      this.waiting.findIndex((w) => w.urgent())
    );
    const [next] = this.waiting.splice(index, 1);
    if (next) next.wake();
    else this.free++;
  }
}

const slots = new Semaphore(config.ytdlp.concurrency);

function baseArgs(): string[] {
  fs.mkdirSync(config.ytdlp.cacheDir, { recursive: true });
  const args = [
    "--no-warnings",
    "--no-update",
    "--js-runtimes",
    config.ytdlp.jsRuntime,
    // Kept on the data volume: the first extraction downloads and solves YouTube's player (up
    // to a minute), and we never want to pay that again after a container restart.
    "--cache-dir",
    config.ytdlp.cacheDir,
    "--socket-timeout",
    "10",
    "--extractor-retries",
    "2",
  ];
  if (config.ytdlp.cookiesFile) args.push("--cookies", config.ytdlp.cookiesFile);
  return args;
}

export async function runYtdlp(
  args: string[],
  { signal, timeoutMs, urgent }: { signal?: AbortSignal; timeoutMs: number; urgent?: () => boolean }
): Promise<string> {
  const release = await slots.acquire(signal, urgent);
  try {
    return await new Promise<string>((resolve, reject) => {
      const child = execFile(
        config.ytdlp.bin,
        [...baseArgs(), ...args],
        { timeout: timeoutMs, maxBuffer: 64 * 1024 * 1024, killSignal: "SIGKILL", signal },
        (error, stdout, stderr) => {
          if (!error) return resolve(stdout);
          if (signal?.aborted) return reject(new AbortedError());
          const failure = error as NodeJS.ErrnoException & { killed?: boolean };
          if (failure.code === "ENOENT") {
            return reject(
              new YtdlpError("extractor", `${config.ytdlp.bin} is not installed on the server`)
            );
          }
          if (failure.killed) {
            return reject(
              new YtdlpError("timeout", `yt-dlp did not answer within ${timeoutMs / 1000}s`)
            );
          }
          const { code, message } = classify(stderr || failure.message);
          reject(new YtdlpError(code, message));
        }
      );
      // Lower priority for yt-dlp and for the JS runtime it forks later (children inherit it).
      if (config.ytdlp.nice && child.pid) {
        try {
          os.setPriority(child.pid, config.ytdlp.nice);
        } catch {
          // Not allowed or already exited: run at normal priority.
        }
      }
      child.stdin?.end();
    });
  } finally {
    release();
  }
}

// ── self-update ────────────────────────────────────────────────────────────────────────────
// YouTube changes every few weeks and an old yt-dlp then fails with confusing errors. The
// standalone binary can update itself in place, so we let it: at boot, daily, and (at most
// hourly) when an extraction fails in a way that looks like a stale extractor.

const DAY_MS = 24 * 60 * 60 * 1000;
const MIN_UPDATE_GAP_MS = 60 * 60 * 1000;
let lastUpdateAttempt = 0;
let updating: Promise<boolean> | null = null;

export function updateYtdlp(reason: string): Promise<boolean> {
  if (!config.ytdlp.autoUpdate) return Promise.resolve(false);
  if (updating) return updating;
  if (Date.now() - lastUpdateAttempt < MIN_UPDATE_GAP_MS) return Promise.resolve(false);
  lastUpdateAttempt = Date.now();

  updating = new Promise<boolean>((resolve) => {
    log.info(`checking for a yt-dlp update (${reason})`);
    execFile(config.ytdlp.bin, ["-U"], { timeout: 120_000 }, (error, stdout, stderr) => {
      const out = `${stdout}\n${stderr}`;
      if (error) {
        log.warn("self-update unavailable:", out.trim().split("\n").at(-1) ?? error.message);
        return resolve(false);
      }
      const updated = /updated yt-dlp to/i.test(out);
      log.info(updated ? out.trim().split("\n").at(-1) : "yt-dlp is up to date");
      resolve(updated);
    });
  }).finally(() => {
    updating = null;
  });
  return updating;
}

export function scheduleYtdlpUpdates(): void {
  void updateYtdlp("startup");
  setInterval(() => void updateYtdlp("daily"), DAY_MS).unref();
}
