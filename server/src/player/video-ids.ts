import fs from "node:fs";
import path from "node:path";
import { logger } from "../log.ts";
import type { QueueItem } from "../types.ts";

const log = logger("video-ids");

const MAX_ENTRIES = 5000;
const SAVE_DELAY_MS = 2000;

type Track = Pick<QueueItem, "trackId" | "artist" | "title">;

/**
 * The YouTube video picked for each track, kept on disk. A track played before skips the
 * yt-dlp search (the slowest step, and the one that triggers YouTube's bot check most) and goes
 * straight to extracting the stream URL of the video that worked last time. No audio is stored.
 */
export interface VideoIdStore {
  get(track: Track): string | undefined;
  set(track: Track, videoId: string): void;
}

/** Keyed by the Deezer track id, or by artist and title for an item without one. */
export const videoIdKey = (track: Track) =>
  track.trackId > 0
    ? `deezer:${track.trackId}`
    : `${track.artist}\u0000${track.title}`.toLowerCase();

export class FileVideoIds implements VideoIdStore {
  /** Insertion order is recency: a hit moves the entry to the end, the oldest are dropped. */
  private ids: Map<string, string>;
  private saveTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly file: string,
    private readonly maxEntries = MAX_ENTRIES
  ) {
    this.ids = load(file);
  }

  get(track: Track): string | undefined {
    const key = videoIdKey(track);
    const id = this.ids.get(key);
    if (id === undefined) return undefined;
    this.ids.delete(key);
    this.ids.set(key, id);
    return id;
  }

  set(track: Track, videoId: string): void {
    const key = videoIdKey(track);
    if (this.ids.get(key) === videoId) return;
    this.ids.delete(key);
    this.ids.set(key, videoId);
    while (this.ids.size > this.maxEntries) {
      const oldest = this.ids.keys().next().value;
      if (oldest === undefined) break;
      this.ids.delete(oldest);
    }
    this.scheduleSave();
  }

  /** Writes now if a save is pending (on shutdown). */
  flush(): void {
    if (!this.saveTimer) return;
    clearTimeout(this.saveTimer);
    this.saveTimer = null;
    this.save();
  }

  private scheduleSave() {
    if (this.saveTimer) return;
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      this.save();
    }, SAVE_DELAY_MS);
  }

  /** Write to a temp file then rename, so a crash mid-write never leaves a truncated file. */
  private save() {
    const tmp = `${this.file}.tmp`;
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      fs.writeFileSync(tmp, JSON.stringify(Object.fromEntries(this.ids)), "utf8");
      fs.renameSync(tmp, this.file);
    } catch (err) {
      log.error("save failed:", err instanceof Error ? err.message : err);
    }
  }
}

function load(file: string): Map<string, string> {
  try {
    const parsed: unknown = JSON.parse(fs.readFileSync(file, "utf8"));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return new Map();
    return new Map(
      Object.entries(parsed).filter(
        (entry): entry is [string, string] => typeof entry[1] === "string"
      )
    );
  } catch {
    return new Map();
  }
}
