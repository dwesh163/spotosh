import { randomUUID } from "node:crypto";
import { config } from "../config.ts";
import { logger } from "../log.ts";
import type { ErrorCode, HistoryItem, PlayerError, QueueItem, Snapshot, Status } from "../types.ts";
import {
  type AudioEngine,
  EngineDownError,
  type EngineEvent,
  type LoadOptions,
  SupersededError,
} from "./engine.ts";
import type { Resolver } from "./resolver.ts";
import type { Segment, SegmentSource } from "./sponsorblock.ts";
import { AbortedError, YtdlpError } from "./ytdlp.ts";

const log = logger("player");

const BACK_STACK_MAX = 30;
const BACK_RESTART_THRESHOLD_MS = 3_000;
const MAX_CONSECUTIVE_FAILURES = 3;
const MAX_RECOVERIES = 2;
const STALL_MS = 20_000;
const PREMATURE_END_MS = 10_000;
const LOAD_DEADLINE_MS = 3 * 60_000;
const RECENT_COUNT = 10;

export type NewItem = Omit<QueueItem, "id" | "addedAt">;

export class QueueFullError extends Error {
  constructor() {
    super(`The queue is full (max ${config.maxQueue})`);
    this.name = "QueueFullError";
  }
}

export class EngineUnavailableError extends Error {
  constructor(cause: unknown) {
    super(`The audio engine did not answer: ${cause instanceof Error ? cause.message : cause}`);
    this.name = "EngineUnavailableError";
  }
}

export type PlayerDeps = {
  engine: AudioEngine;
  resolver: Resolver;
  segments: SegmentSource;
  history: { load(): HistoryItem[]; save(history: HistoryItem[]): void };
  now?: () => number;
  /** Pause before auto-skipping a track that failed, so a broken setup cannot spin. */
  failureDelayMs?: number;
};

type Phase = "idle" | "loading" | "ready";
type PlayOptions = { startAtMs?: number; recovering?: boolean; fresh?: boolean };

/**
 * The single owner of playback state.
 *
 * Every track start gets a fresh `token`. Anything slow (resolving, loading) re-checks it when
 * it comes back, so a result for a track the user has already skipped can never touch the
 * state: that was the root of the "sometimes the song just doesn't start" races.
 */
export class Player {
  private readonly engine: AudioEngine;
  private readonly resolver: Resolver;
  private readonly segmentSource: SegmentSource;
  private readonly store: PlayerDeps["history"];
  private readonly now: () => number;
  private readonly failureDelayMs: number;

  private queue: QueueItem[] = [];
  private current: QueueItem | null = null;
  private phase: Phase = "idle";
  private paused = false;
  private buffering = false;
  private positionMs = 0;
  private durationMs = 0;
  private mediaDurationSec: number | null = null;
  private volume: number = config.mpv.initialVolume;
  private muted = false;
  private listeners = 0;
  private backStack: QueueItem[] = [];
  private history: HistoryItem[];
  private error: PlayerError | null = null;

  private token = 0;
  private abort: AbortController | null = null;
  private failures = 0;
  private recoveries = 0;
  private reloadOnReady = false;
  private lastProgressAt = 0;
  private segments: Segment[] = [];
  private lastSkipTo = -1;
  private failureTimer: Timer | null = null;
  private watchdog: Timer | null = null;
  private unsubscribe: (() => void) | null = null;

  private changeListeners = new Set<(snapshot: Snapshot) => void>();
  private emitScheduled = false;

  constructor(deps: PlayerDeps) {
    this.engine = deps.engine;
    this.resolver = deps.resolver;
    this.segmentSource = deps.segments;
    this.store = deps.history;
    this.now = deps.now ?? Date.now;
    this.failureDelayMs = deps.failureDelayMs ?? 1_000;
    this.history = deps.history.load();
  }

  // ── lifecycle ────────────────────────────────────────────────────────────────────────────

  start(): void {
    this.unsubscribe = this.engine.onEvent((event) => this.onEngineEvent(event));
    this.engine.start();
    this.watchdog = setInterval(() => this.checkStall(), 5_000);
    this.watchdog.unref?.();
  }

  async shutdown(): Promise<void> {
    this.abort?.abort();
    if (this.failureTimer) clearTimeout(this.failureTimer);
    if (this.watchdog) clearInterval(this.watchdog);
    this.unsubscribe?.();
    await this.engine.shutdown();
  }

  // ── observation ──────────────────────────────────────────────────────────────────────────

  onChange(listener: (snapshot: Snapshot) => void): () => void {
    this.changeListeners.add(listener);
    return () => this.changeListeners.delete(listener);
  }

  snapshot(): Snapshot {
    return {
      queue: [...this.queue],
      current: this.current,
      status: this.status(),
      paused: this.paused,
      buffering: this.buffering,
      positionMs: this.positionMs,
      durationMs: this.durationMs,
      volume: this.volume,
      muted: this.muted,
      engineConnected: this.engine.connected,
      listeners: this.listeners,
      canGoBack: this.backStack.length > 0,
      error: this.error,
      recent: this.history.slice(0, RECENT_COUNT),
    };
  }

  /** Cheap, high-frequency view used for the progress ticks (the queue is not re-sent). */
  progress(): { status: Status; positionMs: number; durationMs: number } {
    return { status: this.status(), positionMs: this.positionMs, durationMs: this.durationMs };
  }

  getHistory(): HistoryItem[] {
    return [...this.history];
  }

  setListeners(count: number): void {
    if (count === this.listeners) return;
    this.listeners = count;
    this.emit();
  }

  private status(): Status {
    if (!this.current) return "idle";
    if (this.phase === "loading") return "loading";
    return this.paused ? "paused" : "playing";
  }

  private emit(): void {
    if (this.emitScheduled) return;
    this.emitScheduled = true;
    queueMicrotask(() => {
      this.emitScheduled = false;
      const snapshot = this.snapshot();
      for (const listener of this.changeListeners) {
        try {
          listener(snapshot);
        } catch (err) {
          log.error("change listener threw:", err);
        }
      }
    });
  }

  // ── queue ────────────────────────────────────────────────────────────────────────────────

  /**
   * `autofill` is how the web app asks for recommendations when nothing is happening. Every
   * open browser tab asks at the same moment; only the first request may win.
   */
  add(inputs: NewItem[], mode: "append" | "autofill" = "append"): QueueItem[] | null {
    if (mode === "autofill" && (this.current || this.queue.length > 0 || this.error)) return null;
    if (inputs.length > 0 && this.queue.length >= config.maxQueue) throw new QueueFullError();

    const room = config.maxQueue - this.queue.length;
    const added = inputs.slice(0, room).map((input) => ({
      ...input,
      id: randomUUID(),
      addedAt: this.now(),
    }));
    if (added.length === 0) return added;

    this.queue.push(...added);

    if (!this.current) {
      // Whoever adds to an idle player is asking for music: forget earlier failures.
      this.failures = 0;
      this.error = null;
      this.advance();
    } else {
      this.preloadNext();
      this.emit();
    }
    return added;
  }

  remove(id: string): boolean {
    const before = this.queue.length;
    this.queue = this.queue.filter((item) => item.id !== id);
    if (this.queue.length === before) return false;
    this.preloadNext();
    this.emit();
    return true;
  }

  reorder(ids: string[]): void {
    const byId = new Map(this.queue.map((item) => [item.id, item]));
    const wanted = new Set(ids);
    const ordered = ids.flatMap((id) => byId.get(id) ?? []);
    const rest = this.queue.filter((item) => !wanted.has(item.id));
    this.queue = [...ordered, ...rest];
    this.preloadNext();
    this.emit();
  }

  removeFromHistory(id: string): HistoryItem | null {
    const removed = this.history.find((item) => item.id === id) ?? null;
    if (!removed) return null;
    this.history = this.history.filter((item) => item.id !== id);
    this.store.save(this.history);
    this.emit();
    return removed;
  }

  // ── controls ─────────────────────────────────────────────────────────────────────────────

  async pause(): Promise<void> {
    if (!this.current || this.paused) return;
    if (this.phase === "ready") await this.engineCall(() => this.engine.setPause(true));
    this.paused = true;
    this.emit();
  }

  async resume(): Promise<void> {
    if (!this.current) {
      this.failures = 0;
      this.error = null;
      if (this.queue.length > 0) this.advance();
      else this.emit();
      return;
    }
    if (!this.paused) return;
    if (this.phase === "ready") await this.engineCall(() => this.engine.setPause(false));
    this.paused = false;
    this.lastProgressAt = this.now();
    this.emit();
  }

  skip(): void {
    this.failures = 0;
    this.error = null;
    this.advance();
  }

  async back(): Promise<void> {
    this.failures = 0;
    if (this.current && this.phase === "ready" && this.positionMs > BACK_RESTART_THRESHOLD_MS) {
      return this.seek(0);
    }
    const previous = this.backStack.pop();
    if (!previous) {
      if (this.current && this.phase === "ready") return this.seek(0);
      return;
    }
    // The track we leave goes back to the front, like in any player.
    if (this.current) this.queue.unshift({ ...this.current, id: randomUUID() });
    this.error = null;
    this.play({ ...previous, id: randomUUID() });
  }

  async seek(seconds: number): Promise<void> {
    if (!this.current || this.phase !== "ready") return;
    const max = Math.max(0, this.durationMs / 1000 - 1);
    const target = Math.max(0, Math.min(seconds, max));
    await this.engineCall(() => this.engine.seek(target));
    this.positionMs = Math.round(target * 1000);
    this.lastProgressAt = this.now();
    this.emit();
  }

  async setVolume(value: number): Promise<void> {
    this.volume = Math.max(0, Math.min(100, Math.round(value)));
    // Moving the slider is an obvious "I want to hear it".
    const unmute = this.muted && this.volume > 0;
    if (unmute) this.muted = false;
    await Promise.all([
      this.engine.setVolume(this.volume).catch(this.logEngineError),
      unmute ? this.engine.setMuted(false).catch(this.logEngineError) : undefined,
    ]);
    this.emit();
  }

  async setMuted(muted: boolean): Promise<void> {
    this.muted = muted;
    await this.engine.setMuted(muted).catch(this.logEngineError);
    this.emit();
  }

  dismissError(): void {
    if (!this.error) return;
    this.error = null;
    this.emit();
  }

  private logEngineError = (err: unknown) =>
    log.warn(
      "engine call failed (applied on next load):",
      err instanceof Error ? err.message : err
    );

  private async engineCall(call: () => Promise<void>): Promise<void> {
    try {
      await call();
    } catch (err) {
      throw new EngineUnavailableError(err);
    }
  }

  // ── playing a track ──────────────────────────────────────────────────────────────────────

  /** Moves on: next in the queue, or idle when there is none. */
  private advance(): void {
    if (this.failureTimer) clearTimeout(this.failureTimer);
    this.failureTimer = null;

    // Only a track that actually played belongs in "back".
    if (this.current && this.phase === "ready") {
      this.backStack.push(this.current);
      if (this.backStack.length > BACK_STACK_MAX) this.backStack.shift();
    }

    const next = this.queue[0];
    if (next) {
      this.play(next);
      return;
    }

    this.goIdle();
  }

  private goIdle(): void {
    this.abort?.abort();
    this.token++;
    this.current = null;
    this.phase = "idle";
    this.paused = false;
    this.buffering = false;
    this.positionMs = 0;
    this.durationMs = 0;
    this.segments = [];
    this.reloadOnReady = false;
    this.engine.stop().catch(this.logEngineError);
    this.emit();
  }

  private play(item: QueueItem, options: PlayOptions = {}): void {
    this.abort?.abort();
    const abort = new AbortController();
    this.abort = abort;
    const token = ++this.token;
    if (this.failureTimer) clearTimeout(this.failureTimer);
    this.failureTimer = null;

    this.queue = this.queue.filter((queued) => queued.id !== item.id);
    this.current = item;
    this.dropStaleResolutions();
    this.phase = "loading";
    this.positionMs = options.startAtMs ?? 0;
    this.durationMs = item.durationMs;
    this.mediaDurationSec = null;
    this.buffering = false;
    this.segments = [];
    this.lastSkipTo = -1;
    this.reloadOnReady = false;
    if (!options.recovering) this.recoveries = 0;
    log.info(`▶ ${label(item)}${options.recovering ? " (recovering)" : ""}`);
    this.emit();

    void this.load(token, abort, item, options);
  }

  private async load(
    token: number,
    abort: AbortController,
    item: QueueItem,
    options: PlayOptions
  ): Promise<void> {
    const stale = () => token !== this.token;
    const signal = AbortSignal.any([abort.signal, AbortSignal.timeout(LOAD_DEADLINE_MS)]);

    try {
      let stream = await this.resolver.resolve(item, { signal, fresh: options.fresh });
      if (stale()) return;

      try {
        await this.engine.load(stream, this.loadOptions(options.startAtMs));
      } catch (err) {
        if (stale() || err instanceof SupersededError || err instanceof EngineDownError) throw err;
        // Most often an expired or refused URL. One fresh try on another video before giving up.
        log.warn(`mpv refused ${stream.videoId} (${errorMessage(err)}), resolving again`);
        this.resolver.invalidate(item);
        stream = await this.resolver.resolve(item, {
          signal,
          fresh: true,
          exclude: [stream.videoId],
        });
        if (stale()) return;
        await this.engine.load(stream, this.loadOptions(options.startAtMs));
      }
      if (stale()) return;

      this.phase = "ready";
      this.failures = 0;
      this.error = null;
      this.lastProgressAt = this.now();
      // mpv may have reported the real duration while we were still waiting for the load.
      if (this.mediaDurationSec) this.durationMs = Math.round(this.mediaDurationSec * 1000);
      this.engine.setPause(this.paused).catch(this.logEngineError);
      if (!options.recovering) this.remember(item);
      this.emit();

      void this.segmentSource.fetch(stream.videoId, stream.durationSec).then((segments) => {
        if (!stale()) this.segments = segments;
      });
      this.preloadNext();
    } catch (err) {
      if (stale() || err instanceof SupersededError) return;
      if (err instanceof EngineDownError) {
        // Not this track's fault: wait for mpv to come back, then start it again.
        log.warn("audio engine unavailable, will retry when it is back");
        this.reloadOnReady = true;
        this.emit();
        return;
      }
      if (err instanceof AbortedError) {
        // Our own abort means the track was replaced (stale, handled above); otherwise it's the deadline.
        if (abort.signal.aborted) return;
        this.trackFailed(token, item, new YtdlpError("timeout", "Gave up after 3 minutes"));
        return;
      }
      this.trackFailed(token, item, err);
    }
  }

  private loadOptions(startAtMs?: number): LoadOptions {
    return {
      paused: this.paused,
      volume: this.volume,
      muted: this.muted,
      startSeconds: startAtMs ? startAtMs / 1000 : undefined,
    };
  }

  private trackFailed(token: number, item: QueueItem, err: unknown): void {
    const { code, message } = describe(err);
    this.failures++;
    log.error(`✕ ${label(item)} failed (${code}): ${message}`);

    const tooMany = this.failures >= MAX_CONSECUTIVE_FAILURES;
    this.error = {
      code: tooMany ? "too_many_failures" : code,
      message: tooMany
        ? `Stopped after ${this.failures} tracks in a row failed. ${message}`
        : message,
      track: label(item),
      at: this.now(),
    };

    // Do not touch "back": this track never played.
    this.current = null;
    this.phase = "idle";
    this.paused = false;
    this.buffering = false;
    this.positionMs = 0;
    this.durationMs = 0;
    this.engine.stop().catch(this.logEngineError);
    this.emit();

    if (tooMany || this.queue.length === 0) return;
    this.failureTimer = setTimeout(() => {
      this.failureTimer = null;
      if (token === this.token && !this.current) this.advance();
    }, this.failureDelayMs);
  }

  private remember(item: QueueItem): void {
    const entry: HistoryItem = { ...item, playedAt: this.now() };
    this.history = [entry, ...this.history.filter((h) => h.id !== item.id)].slice(
      0,
      config.maxHistory
    );
    this.store.save(this.history);
  }

  private preloadNext(): void {
    this.dropStaleResolutions();
    // While a track is loading it has priority over any background resolution.
    if (this.phase !== "ready") return;
    const head = this.queue[0];
    if (head) this.resolver.prefetch(head);
  }

  /** Only the current and next tracks are worth resolving: cancel the searches for the others. */
  private dropStaleResolutions(): void {
    const keep = [this.current, this.queue[0]].filter((item): item is QueueItem => !!item);
    this.resolver.keepOnly(keep);
  }

  // ── engine events ────────────────────────────────────────────────────────────────────────

  private onEngineEvent(event: EngineEvent): void {
    switch (event.type) {
      case "ready":
        this.onEngineReady();
        return;
      case "exit":
        this.onEngineExit();
        return;
      case "time":
        this.onTime(event.seconds);
        return;
      case "duration":
        if (this.current && event.seconds > 0) {
          this.mediaDurationSec = event.seconds;
          if (this.phase === "ready") {
            this.durationMs = Math.round(event.seconds * 1000);
            this.emit();
          }
        }
        return;
      case "pause":
        if (this.phase === "ready" && this.paused !== event.paused) {
          this.paused = event.paused;
          this.emit();
        }
        return;
      case "buffering":
        if (this.phase === "ready" && this.buffering !== event.buffering) {
          this.buffering = event.buffering;
          this.emit();
        }
        return;
      case "end":
        this.onEnd(event);
        return;
    }
  }

  private onEngineReady(): void {
    this.engine.setVolume(this.volume).catch(this.logEngineError);
    this.engine.setMuted(this.muted).catch(this.logEngineError);
    if (this.reloadOnReady && this.current) {
      this.play(this.current, { startAtMs: this.positionMs, recovering: true });
    } else {
      this.emit();
    }
  }

  private onEngineExit(): void {
    log.warn("audio engine exited");
    this.buffering = false;
    if (this.current) {
      this.phase = "loading";
      this.reloadOnReady = true;
    }
    this.emit();
  }

  private onTime(seconds: number): void {
    if (this.phase !== "ready") return;
    const ms = Math.round(seconds * 1000);
    if (ms !== this.positionMs) {
      this.positionMs = ms;
      this.lastProgressAt = this.now();
    }
    this.skipSegmentAt(seconds);
  }

  private skipSegmentAt(seconds: number): void {
    const segment = this.segments.find((s) => seconds >= s.start && seconds < s.end - 0.3);
    if (!segment || this.lastSkipTo === segment.end) return;
    this.lastSkipTo = segment.end;
    log.info(`skipping ${segment.start.toFixed(1)}s-${segment.end.toFixed(1)}s`);
    this.engine.seek(segment.end).catch(this.logEngineError);
  }

  private onEnd(event: Extract<EngineEvent, { type: "end" }>): void {
    // Anything outside "ready" describes a file we already replaced, or a load that reports
    // its own failure through the rejected promise.
    if (this.phase !== "ready" || !this.current) return;

    if (event.reason === "eof") {
      const early =
        this.mediaDurationSec !== null && this.positionMs < this.durationMs - PREMATURE_END_MS;
      if (early && this.recoveries < MAX_RECOVERIES) {
        this.recover(`stream ended early at ${Math.round(this.positionMs / 1000)}s`);
        return;
      }
      log.info(`✓ ${label(this.current)} finished`);
      this.advance();
      return;
    }
    if (event.reason === "error") {
      this.recover(event.detail ?? "the stream failed");
    }
  }

  /** The stream broke mid-song (expired URL, dropped connection): pick up where we were. */
  private recover(reason: string): void {
    const item = this.current;
    if (!item) return;
    if (this.recoveries >= MAX_RECOVERIES) {
      this.trackFailed(this.token, item, new YtdlpError("playback", reason));
      return;
    }
    this.recoveries++;
    log.warn(`recovering ${label(item)} (${reason}), attempt ${this.recoveries}`);
    this.resolver.invalidate(item);
    this.play(item, { startAtMs: this.positionMs, recovering: true, fresh: true });
  }

  /** Called on a timer; exposed so tests do not need real time. */
  checkStall(): void {
    if (this.phase !== "ready" || this.paused || this.buffering || !this.engine.connected) return;
    if (this.now() - this.lastProgressAt < STALL_MS) return;
    this.lastProgressAt = this.now();
    this.recover("playback stalled");
  }
}

const label = (item: QueueItem) => (item.artist ? `${item.artist} - ${item.title}` : item.title);

const errorMessage = (err: unknown) => (err instanceof Error ? err.message : String(err));

function describe(err: unknown): { code: ErrorCode; message: string } {
  if (err instanceof YtdlpError) return { code: err.code, message: err.message };
  return { code: "playback", message: errorMessage(err) };
}
