export type QueueItem = {
  id: string;
  trackId: number;
  title: string;
  artist: string;
  album: string;
  artwork: string;
  durationMs: number;
  addedAt: number;
  /** Whoever queued it; null for a recommendation added on its own. */
  addedBy: Adder | null;
};

/** Who added a track, as others see them: never the email that identifies them. */
export type Adder = {
  name: string;
  /** Profile picture URL (https), or "" when there is none. */
  avatar: string;
};

export type HistoryItem = QueueItem & { playedAt: number };

/**
 * Something someone just did, for the screens to announce (`activity` event). Not part of the
 * state: a screen that connects later has nothing to announce.
 */
export type Activity = {
  id: number;
  kind: "skip" | "add";
  /** Who did it; null for the kiosk or anyone without a name. */
  by: Adder | null;
  /** The track skipped, or the first track added. */
  title: string;
  /** How many tracks were added (1 for a skip). */
  count: number;
  at: number;
};

/** What the player is doing right now. `paused` is a separate flag: you can pause while loading. */
export type Status = "idle" | "loading" | "playing" | "paused";

export type ErrorCode =
  | "blocked"
  | "unavailable"
  | "not_found"
  | "network"
  | "timeout"
  | "extractor"
  | "playback"
  | "engine"
  | "too_many_failures";

export type PlayerError = {
  code: ErrorCode;
  message: string;
  /** "Artist - Title" of the track that failed, when there is one. */
  track: string | null;
  at: number;
};

export type Snapshot = {
  queue: QueueItem[];
  current: QueueItem | null;
  status: Status;
  paused: boolean;
  buffering: boolean;
  positionMs: number;
  durationMs: number;
  volume: number;
  muted: boolean;
  engineConnected: boolean;
  listeners: number;
  canGoBack: boolean;
  error: PlayerError | null;
  recent: HistoryItem[];
};
