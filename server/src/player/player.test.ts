import { beforeEach, describe, expect, test } from "bun:test";
import type { HistoryItem, QueueItem } from "../types.ts";
import {
  type AudioEngine,
  EngineDownError,
  type EngineEvent,
  type LoadOptions,
  type StreamSource,
  SupersededError,
} from "./engine.ts";
import { type NewItem, Player } from "./player.ts";
import type { ResolvedStream, ResolveOptions, Resolver } from "./resolver.ts";
import type { Segment, SegmentSource } from "./sponsorblock.ts";
import { AbortedError, YtdlpError } from "./ytdlp.ts";

// ── fakes ──────────────────────────────────────────────────────────────────────────────────

type Deferred<T> = { promise: Promise<T>; resolve: (v: T) => void; reject: (e: unknown) => void };
function deferred<T>(): Deferred<T> {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  promise.catch(() => {});
  return { promise, resolve, reject };
}

const tick = () => new Promise<void>((r) => setTimeout(r, 0));
async function settle() {
  for (let i = 0; i < 5; i++) await tick();
}

class FakeEngine implements AudioEngine {
  connected = true;
  listeners = new Set<(e: EngineEvent) => void>();
  loads: Array<{ source: StreamSource; options: LoadOptions; done: Deferred<void> }> = [];
  calls: string[] = [];
  autoLoad = true;

  onEvent(l: (e: EngineEvent) => void) {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }
  emit(e: EngineEvent) {
    for (const l of this.listeners) l(e);
  }
  start() {}
  load(source: StreamSource, options: LoadOptions) {
    // A newer load supersedes the pending one, exactly like the real engine.
    for (const prev of this.loads) prev.done.reject(new SupersededError());
    const done = deferred<void>();
    this.loads.push({ source, options, done });
    if (this.autoLoad) done.resolve();
    return done.promise;
  }
  async setPause(p: boolean) {
    this.calls.push(`pause:${p}`);
  }
  async seek(s: number) {
    this.calls.push(`seek:${s}`);
  }
  async setVolume(v: number) {
    this.calls.push(`volume:${v}`);
  }
  async setMuted(m: boolean) {
    this.calls.push(`mute:${m}`);
  }
  async stop() {
    this.calls.push("stop");
  }
  async shutdown() {}
}

class FakeResolver implements Resolver {
  resolutions: Array<{
    title: string;
    options: ResolveOptions | undefined;
    done: Deferred<ResolvedStream>;
  }> = [];
  prefetched: string[] = [];
  invalidated: string[] = [];
  /** Per-title behaviour; default resolves immediately. */
  behaviour = new Map<string, (opts?: ResolveOptions) => Promise<ResolvedStream>>();

  resolve(item: QueueItem, options?: ResolveOptions) {
    const custom = this.behaviour.get(item.title);
    if (custom) return custom(options);
    return Promise.resolve(stream(item.title));
  }
  prefetch(item: QueueItem) {
    this.prefetched.push(item.title);
  }
  invalidate(item: QueueItem) {
    this.invalidated.push(item.title);
  }
  playedVideos: string[] = [];
  played(item: QueueItem, videoId: string) {
    this.playedVideos.push(`${item.title}:${videoId}`);
  }
}

const stream = (name: string): ResolvedStream => ({
  url: `https://example.test/${name}`,
  headers: { "User-Agent": "test" },
  videoId: `vid-${name}`,
  title: name,
  durationSec: 200,
  expiresAt: Date.now() + 3_600_000,
});

class FakeSegments implements SegmentSource {
  result: Segment[] = [];
  async fetch() {
    return this.result;
  }
}

const track = (title: string, durationMs = 200_000): NewItem => ({
  trackId: title.length,
  title,
  artist: "Artist",
  album: "Album",
  artwork: "",
  durationMs,
});

let engine: FakeEngine;
let resolver: FakeResolver;
let segments: FakeSegments;
let saved: HistoryItem[];
let player: Player;

beforeEach(() => {
  engine = new FakeEngine();
  resolver = new FakeResolver();
  segments = new FakeSegments();
  saved = [];
  player = new Player({
    engine,
    resolver,
    segments,
    history: {
      load: () => [],
      save: (h) => {
        saved = h;
      },
    },
    failureDelayMs: 0,
  });
  player.start();
});

const titles = () => player.snapshot().queue.map((q) => q.title);
const nowPlaying = () => player.snapshot().current?.title ?? null;

// ── tests ──────────────────────────────────────────────────────────────────────────────────

describe("starting playback", () => {
  test("adding to an idle player starts the first track and goes loading -> playing", async () => {
    engine.autoLoad = false;
    player.add([track("A"), track("B")]);
    await settle();

    expect(nowPlaying()).toBe("A");
    expect(player.snapshot().status).toBe("loading");
    expect(titles()).toEqual(["B"]);

    engine.loads[0]?.done.resolve();
    await settle();
    expect(player.snapshot().status).toBe("playing");
    expect(saved[0]?.title).toBe("A");
  });

  test("adding to the queue while PAUSED does not interrupt the paused track", async () => {
    player.add([track("A")]);
    await settle();
    await player.pause();
    expect(player.snapshot().status).toBe("paused");

    player.add([track("B")]);
    await settle();

    expect(nowPlaying()).toBe("A");
    expect(titles()).toEqual(["B"]);
    expect(player.snapshot().status).toBe("paused");
  });

  test("the next track is prefetched once the current one is playing", async () => {
    player.add([track("A"), track("B")]);
    await settle();
    expect(resolver.prefetched).toContain("B");
  });
});

describe("races", () => {
  test("skipping while a track is still resolving cancels it: the late result is ignored", async () => {
    const slow = deferred<ResolvedStream>();
    resolver.behaviour.set("A", () => slow.promise);
    player.add([track("A"), track("B")]);
    await settle();
    expect(player.snapshot().status).toBe("loading");

    player.skip();
    await settle();
    expect(nowPlaying()).toBe("B");
    expect(player.snapshot().status).toBe("playing");

    slow.resolve(stream("A")); // A finally resolves, long after being skipped
    await settle();
    expect(nowPlaying()).toBe("B");
    expect(engine.loads.map((l) => l.source.url)).toEqual(["https://example.test/B"]);
  });

  test("a stale 'end-file: stop' for the replaced file does not skip the new track", async () => {
    player.add([track("A"), track("B"), track("C")]);
    await settle();
    player.skip();
    await settle();
    expect(nowPlaying()).toBe("B");

    engine.emit({ type: "end", reason: "stop" });
    await settle();
    expect(nowPlaying()).toBe("B");
  });

  test("two skips in a row land on the right track, once", async () => {
    player.add([track("A"), track("B"), track("C"), track("D")]);
    await settle();
    player.skip();
    player.skip();
    await settle();
    expect(nowPlaying()).toBe("C");
    expect(titles()).toEqual(["D"]);
  });

  test("natural end advances exactly once", async () => {
    player.add([track("A"), track("B"), track("C")]);
    await settle();
    engine.emit({ type: "end", reason: "eof" });
    await settle();
    expect(nowPlaying()).toBe("B");
    expect(titles()).toEqual(["C"]);
  });

  test("natural end with an empty queue goes idle", async () => {
    player.add([track("A")]);
    await settle();
    engine.emit({ type: "end", reason: "eof" });
    await settle();
    expect(player.snapshot().status).toBe("idle");
    expect(nowPlaying()).toBeNull();
  });
});

describe("failures", () => {
  test("a track that fails to resolve is reported and the next one starts loading", async () => {
    resolver.behaviour.set("A", () =>
      Promise.reject(new YtdlpError("unavailable", "Video unavailable"))
    );
    resolver.behaviour.set("B", () => new Promise(() => {})); // B is still resolving
    player.add([track("A"), track("B")]);
    await settle();
    await tick();

    expect(nowPlaying()).toBe("B");
    expect(player.snapshot().status).toBe("loading");
    expect(player.snapshot().error?.track).toBe("Artist - A");
    expect(player.snapshot().error?.code).toBe("unavailable");
  });

  test("the error clears once a track plays", async () => {
    resolver.behaviour.set("A", () => Promise.reject(new YtdlpError("unavailable", "gone")));
    player.add([track("A"), track("B")]);
    await settle();
    await tick();
    expect(player.snapshot().status).toBe("playing");
    expect(player.snapshot().error).toBeNull();
  });

  test("mpv refusing the URL triggers one fresh resolution that excludes the bad video", async () => {
    let firstLoad = true;
    const original = engine.load.bind(engine);
    engine.load = (source, options) => {
      if (firstLoad) {
        firstLoad = false;
        return Promise.reject(new Error("HTTP error 403 Forbidden"));
      }
      return original(source, options);
    };
    const seen: Array<ResolveOptions | undefined> = [];
    resolver.behaviour.set("A", (opts) => {
      seen.push(opts);
      return Promise.resolve(stream("A"));
    });

    player.add([track("A")]);
    await settle();

    expect(seen[1]?.fresh).toBe(true);
    expect(seen[1]?.exclude).toEqual(["vid-A"]);
    expect(resolver.invalidated).toContain("A");
    expect(player.snapshot().status).toBe("playing");
  });

  test("only the video the engine actually loaded is remembered for the track", async () => {
    let firstLoad = true;
    const original = engine.load.bind(engine);
    engine.load = (source, options) => {
      if (firstLoad) {
        firstLoad = false;
        return Promise.reject(new Error("HTTP error 403 Forbidden"));
      }
      return original(source, options);
    };
    let calls = 0;
    resolver.behaviour.set("A", () =>
      Promise.resolve(calls++ === 0 ? stream("A") : { ...stream("A"), videoId: "vid-A2" })
    );

    player.add([track("A")]);
    await settle();

    expect(resolver.playedVideos).toEqual(["A:vid-A2"]);
  });

  test("three failures in a row stop playback instead of hammering YouTube", async () => {
    for (const t of ["A", "B", "C", "D"]) {
      resolver.behaviour.set(t, () => Promise.reject(new YtdlpError("blocked", "bot check")));
    }
    player.add([track("A"), track("B"), track("C"), track("D")]);
    for (let i = 0; i < 6; i++) await settle();

    expect(player.snapshot().status).toBe("idle");
    expect(player.snapshot().error?.code).toBe("too_many_failures");
    expect(titles()).toEqual(["D"]); // D was never attempted
  });

  test("autofill is refused while an error is pending, so a broken setup cannot loop", async () => {
    resolver.behaviour.set("A", () => Promise.reject(new YtdlpError("blocked", "bot check")));
    player.add([track("A")]);
    await settle();
    expect(player.snapshot().error).not.toBeNull();
    expect(player.add([track("R1")], "autofill")).toBeNull();
  });

  test("a mid-song stream error resumes from the same position", async () => {
    player.add([track("A")]);
    await settle();
    engine.emit({ type: "duration", seconds: 200 });
    engine.emit({ type: "time", seconds: 42 });
    engine.emit({ type: "end", reason: "error", detail: "403" });
    await settle();

    expect(nowPlaying()).toBe("A");
    expect(engine.loads.at(-1)?.options.startSeconds).toBe(42);
    expect(resolver.invalidated).toContain("A");
  });

  test("a stall is detected and recovered", async () => {
    let clock = 1_000_000;
    player = new Player({
      engine,
      resolver,
      segments,
      history: { load: () => [], save: () => {} },
      failureDelayMs: 0,
      now: () => clock,
    });
    player.start();
    player.add([track("A")]);
    await settle();
    engine.emit({ type: "time", seconds: 10 });
    const loadsBefore = engine.loads.length;

    clock += 25_000;
    player.checkStall();
    await settle();
    expect(engine.loads.length).toBe(loadsBefore + 1);
    expect(nowPlaying()).toBe("A");
  });
});

describe("engine crash", () => {
  test("if mpv dies while playing, the track restarts at the same position when it is back", async () => {
    player.add([track("A")]);
    await settle();
    engine.emit({ type: "time", seconds: 30 });
    engine.connected = false;
    engine.emit({ type: "exit", code: 1 });
    expect(player.snapshot().status).toBe("loading");

    engine.connected = true;
    engine.emit({ type: "ready" });
    await settle();
    expect(player.snapshot().status).toBe("playing");
    expect(engine.loads.at(-1)?.options.startSeconds).toBe(30);
  });

  test("a load that fails because mpv is down is not blamed on the track", async () => {
    engine.load = () => Promise.reject(new EngineDownError());
    player.add([track("A"), track("B")]);
    await settle();
    expect(nowPlaying()).toBe("A");
    expect(player.snapshot().error).toBeNull();
    expect(titles()).toEqual(["B"]);
  });
});

describe("autofill", () => {
  test("only the first request wins when several tabs ask at once", async () => {
    const first = player.add([track("R1"), track("R2")], "autofill");
    const second = player.add([track("R1"), track("R2")], "autofill");
    await settle();
    expect(first).toHaveLength(2);
    expect(second).toBeNull();
    expect(nowPlaying()).toBe("R1");
    expect(titles()).toEqual(["R2"]);
  });
});

describe("back", () => {
  test("goes to the previous track and keeps the one it left next in line", async () => {
    player.add([track("A"), track("B")]);
    await settle();
    player.skip();
    await settle();
    expect(nowPlaying()).toBe("B");
    expect(player.snapshot().canGoBack).toBe(true);

    await player.back();
    await settle();
    expect(nowPlaying()).toBe("A");
    expect(titles()).toEqual(["B"]);
  });

  test("restarts the current track when more than 3 seconds in", async () => {
    player.add([track("A"), track("B")]);
    await settle();
    player.skip();
    await settle();
    engine.emit({ type: "duration", seconds: 200 });
    engine.emit({ type: "time", seconds: 12 });
    await player.back();
    expect(nowPlaying()).toBe("B");
    expect(engine.calls).toContain("seek:0");
  });
});

describe("controls", () => {
  test("pausing while the track is still loading is honoured once it loads", async () => {
    engine.autoLoad = false;
    player.add([track("A")]);
    await settle();
    await player.pause();
    engine.loads[0]?.done.resolve();
    await settle();
    expect(player.snapshot().status).toBe("paused");
    expect(engine.calls).toContain("pause:true");
  });

  test("volume is clamped and moving it unmutes", async () => {
    await player.setMuted(true);
    await player.setVolume(150);
    const s = player.snapshot();
    expect(s.volume).toBe(100);
    expect(s.muted).toBe(false);
  });

  test("seek is clamped to the track length", async () => {
    player.add([track("A")]);
    await settle();
    engine.emit({ type: "duration", seconds: 100 });
    await player.seek(500);
    expect(engine.calls).toContain("seek:99");
  });

  test("resume on an idle player with a queue starts it", async () => {
    player.add([track("A")]);
    await settle();
    engine.emit({ type: "end", reason: "eof" });
    await settle();
    player.add([track("B")]);
    await settle();
    expect(nowPlaying()).toBe("B");
  });
});

describe("sponsor segments", () => {
  test("skips a segment once, and does not loop if the player lands inside it again", async () => {
    segments.result = [{ start: 10, end: 20 }];
    player.add([track("A")]);
    await settle();
    engine.emit({ type: "time", seconds: 10.5 });
    engine.emit({ type: "time", seconds: 11 });
    expect(engine.calls.filter((c) => c === "seek:20")).toHaveLength(1);
  });
});

describe("queue", () => {
  test("reorder keeps unknown ids out and appends what was not listed", async () => {
    player.add([track("A"), track("B"), track("C"), track("D")]);
    await settle();
    const [b, c, d] = player.snapshot().queue;
    player.reorder([d?.id ?? "", "bogus", b?.id ?? ""]);
    expect(titles()).toEqual(["D", "B", "C"]);
    expect(c?.title).toBe("C");
  });

  test("remove reports whether anything was removed", async () => {
    player.add([track("A"), track("B")]);
    await settle();
    const id = player.snapshot().queue[0]?.id ?? "";
    expect(player.remove(id)).toBe(true);
    expect(player.remove(id)).toBe(false);
  });

  test("a resolution cancelled by a skip is not reported as a failure", async () => {
    resolver.behaviour.set(
      "A",
      (opts) =>
        new Promise((_, reject) =>
          opts?.signal?.addEventListener("abort", () => reject(new AbortedError()))
        )
    );
    player.add([track("A"), track("B")]);
    await settle();
    player.skip();
    await settle();
    expect(player.snapshot().error).toBeNull();
    expect(nowPlaying()).toBe("B");
    expect(player.snapshot().status).toBe("playing");
  });
});
