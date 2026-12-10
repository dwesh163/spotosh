import { logger } from "../log.ts";
import type { Player } from "../player/player.ts";
import type { Activity, Snapshot } from "../types.ts";

const log = logger("events");

const HEARTBEAT_MS = 10_000;
const PROGRESS_MS = 1_000;

type Client = { id: number; user: string; write: (chunk: string) => boolean };

const encoder = new TextEncoder();

/**
 * Server-sent events to every open tab.
 *
 * Three kinds of messages: `state` (the whole snapshot, only when something changed),
 * `progress` (a few bytes, once a second while playing) and `activity` (someone skipped or
 * added a track, for the screens to announce). A comment line goes out every few
 * seconds so a paused, idle player is not mistaken for a dead connection by a proxy or by the
 * browser: a silent stream is exactly how a UI ends up showing stale state.
 */
export class EventHub {
  private clients = new Map<number, Client>();
  private nextId = 1;

  constructor(private readonly player: Player) {
    player.onChange((snapshot) => this.broadcastState(snapshot));
    setInterval(() => this.heartbeat(), HEARTBEAT_MS).unref();
    setInterval(() => this.progress(), PROGRESS_MS).unref();
  }

  /** Distinct signed-in users, not tabs: one person with three tabs is one listener. */
  private listenerCount(): number {
    return new Set([...this.clients.values()].map((c) => c.user)).size;
  }

  connect(user: string, controller: ReadableStreamDefaultController<Uint8Array>): () => void {
    const client: Client = {
      id: this.nextId++,
      user,
      write: (chunk) => {
        try {
          controller.enqueue(encoder.encode(chunk));
          return true;
        } catch {
          return false;
        }
      },
    };
    this.clients.set(client.id, client);
    log.info(`${user} connected (${this.clients.size} connections)`);

    // Tell this client first, then let everyone learn about the new listener count.
    this.player.setListeners(this.listenerCount());
    client.write(formatEvent("state", this.player.snapshot()));

    return () => {
      if (!this.clients.delete(client.id)) return;
      log.info(`${user} disconnected (${this.clients.size} connections)`);
      this.player.setListeners(this.listenerCount());
    };
  }

  private fanOut(chunk: string) {
    for (const client of [...this.clients.values()]) {
      if (!client.write(chunk)) {
        this.clients.delete(client.id);
        this.player.setListeners(this.listenerCount());
      }
    }
  }

  private broadcastState(snapshot: Snapshot) {
    if (this.clients.size > 0) this.fanOut(formatEvent("state", snapshot));
  }

  private nextActivityId = 1;

  announce(activity: Omit<Activity, "id" | "at">) {
    if (this.clients.size === 0) return;
    const full: Activity = { ...activity, id: this.nextActivityId++, at: Date.now() };
    this.fanOut(formatEvent("activity", full));
  }

  private heartbeat() {
    if (this.clients.size > 0) this.fanOut(": ping\n\n");
  }

  private progress() {
    if (this.clients.size === 0) return;
    const progress = this.player.progress();
    if (progress.status === "playing") this.fanOut(formatEvent("progress", progress));
  }
}

function formatEvent(event: string, data: unknown): string {
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}
