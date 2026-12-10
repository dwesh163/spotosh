import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { QueueItem } from "../types.ts";

// A fake yt-dlp: logs each run, takes 0.3 s (1.5 s for a query containing "slow"), and prints
// what the resolver expects. Set up before the resolver reads its config, which is why the
// tests run with --isolate (each file gets its own modules).
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "spotosh-resolver-"));
const runs = path.join(dir, "runs.log");
const bin = path.join(dir, "yt-dlp");
fs.writeFileSync(
  bin,
  `#!/bin/sh
last=""; for a in "$@"; do last="$a"; done
echo "start $last" >> "${runs}"
case "$last" in *slow*) sleep 1.5 ;; *) sleep 0.3 ;; esac
case "$last" in
  ytsearch*) echo '{"id":"v1","duration":200,"live_status":"not_live","title":"t"}' ;;
  *) echo '{"url":"https://example.test/a?expire=4102444800","title":"t","duration":200}' ;;
esac
echo "end $last" >> "${runs}"
`,
  { mode: 0o755 }
);
process.env.YTDLP_BIN = bin;
process.env.YTDLP_CONCURRENCY = "1";
process.env.YTDLP_AUTO_UPDATE = "false";
process.env.YTDLP_NICE = "0";
process.env.DATA_DIR = dir;

const { YtdlpResolver } = await import("./resolver.ts");
const { Semaphore, AbortedError } = await import("./ytdlp.ts");

const item = (title: string): QueueItem => ({
  id: title,
  trackId: 1,
  title,
  artist: "Artist",
  album: "",
  artwork: "",
  durationMs: 200_000,
  addedAt: 0,
});

/** The searches that yt-dlp started, in order, by track title. */
const searches = () =>
  fs
    .readFileSync(runs, "utf8")
    .split("\n")
    .flatMap((line) => line.match(/^start ytsearch\d+:Artist (.+)$/)?.[1] ?? []);

beforeEach(() => fs.writeFileSync(runs, ""));
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

describe("Semaphore", () => {
  test("a free slot goes to the first urgent waiter, asked at release time", async () => {
    const slots = new Semaphore(1);
    const order: string[] = [];
    const release = await slots.acquire();
    let bUrgent = false;
    const wait = (name: string, urgent?: () => boolean) =>
      slots.acquire(undefined, urgent).then((done) => {
        order.push(name);
        done();
      });
    const all = [wait("a"), wait("b", () => bUrgent), wait("c", () => true)];
    bUrgent = true; // became urgent while queued
    release();
    await Promise.all(all);
    expect(order).toEqual(["b", "c", "a"]);
  });

  test("an aborted waiter leaves the queue", async () => {
    const slots = new Semaphore(1);
    const release = await slots.acquire();
    const abort = new AbortController();
    const waiting = slots.acquire(abort.signal);
    abort.abort();
    await expect(waiting).rejects.toBeInstanceOf(AbortedError);
    release();
    const next = await slots.acquire();
    next();
  });
});

describe("YtdlpResolver", () => {
  test("the track being played is searched before the prefetches", async () => {
    const resolver = new YtdlpResolver();
    resolver.prefetch(item("slow one"));
    await Bun.sleep(100); // yt-dlp is now busy with it
    resolver.prefetch(item("B"));
    const played = resolver.resolve(item("C"));
    await played;
    expect(searches().slice(0, 2)).toEqual(["slow one", "C"]);
    resolver.keepOnly([]);
  });

  test("keepOnly cancels the other tracks, running or waiting", async () => {
    const resolver = new YtdlpResolver();
    resolver.prefetch(item("slow skipped"));
    resolver.prefetch(item("also skipped"));
    await Bun.sleep(100);
    const started = Date.now();
    resolver.keepOnly([item("D")]);
    await resolver.resolve(item("D"));
    // Without the cancel, D would wait ~2 s behind the skipped tracks.
    expect(Date.now() - started).toBeLessThan(1_200);
    expect(searches()).toEqual(["slow skipped", "D"]);
  });

  test("playing a prefetched track makes its pending search urgent", async () => {
    const resolver = new YtdlpResolver();
    resolver.prefetch(item("slow first"));
    await Bun.sleep(100);
    resolver.prefetch(item("E"));
    resolver.prefetch(item("F"));
    await resolver.resolve(item("F"));
    expect(searches().slice(0, 2)).toEqual(["slow first", "F"]);
    resolver.keepOnly([]);
  });
});
