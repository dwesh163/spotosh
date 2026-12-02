/** What the player needs from an audio backend. mpv implements it; tests use a fake. */

export type EndReason = "eof" | "error" | "stop" | "quit" | "redirect" | "unknown";

export type EngineEvent =
  | { type: "ready" }
  | { type: "exit"; code: number | null }
  | { type: "time"; seconds: number }
  | { type: "duration"; seconds: number }
  | { type: "pause"; paused: boolean }
  | { type: "buffering"; buffering: boolean }
  | { type: "end"; reason: EndReason; detail?: string };

export type StreamSource = {
  url: string;
  headers: Record<string, string>;
};

export type LoadOptions = {
  paused: boolean;
  volume: number;
  muted: boolean;
  /** Resume position (crash recovery). */
  startSeconds?: number;
};

/** Thrown by `load()` when a newer `load()`/`stop()` replaced it: not a failure, just stale. */
export class SupersededError extends Error {
  constructor() {
    super("superseded");
    this.name = "SupersededError";
  }
}

/** The audio engine is down or restarting: not the track's fault, so it must not be skipped. */
export class EngineDownError extends Error {
  constructor(message = "the audio engine (mpv) is not running") {
    super(message);
    this.name = "EngineDownError";
  }
}

export interface AudioEngine {
  readonly connected: boolean;
  onEvent(listener: (event: EngineEvent) => void): () => void;
  start(): void;
  /** Resolves once the file is loaded and audible. Rejects with the reason it could not be. */
  load(source: StreamSource, options: LoadOptions): Promise<void>;
  setPause(paused: boolean): Promise<void>;
  seek(seconds: number): Promise<void>;
  setVolume(volume: number): Promise<void>;
  setMuted(muted: boolean): Promise<void>;
  /** Unload the current file and go back to idle. */
  stop(): Promise<void>;
  shutdown(): Promise<void>;
}
