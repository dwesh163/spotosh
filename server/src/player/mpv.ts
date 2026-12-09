import { type ChildProcess, spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import { config } from "../config.ts";
import { logger } from "../log.ts";
import {
  type AudioEngine,
  type EndReason,
  EngineDownError,
  type EngineEvent,
  type LoadOptions,
  type StreamSource,
  SupersededError,
} from "./engine.ts";

const log = logger("mpv");

const COMMAND_TIMEOUT_MS = 5_000;
const LOAD_TIMEOUT_MS = 45_000;
const CONNECT_TIMEOUT_MS = 15_000;
const MAX_BACKOFF_MS = 10_000;

type Pending = { resolve: (data: unknown) => void; reject: (err: Error) => void; timer: Timer };
type PendingLoad = { resolve: () => void; reject: (err: Error) => void; timer: Timer };

// Property observers, ids are arbitrary but must be stable.
const OBSERVED = [
  [1, "time-pos"],
  [2, "pause"],
  [3, "duration"],
  [4, "paused-for-cache"],
] as const;

const END_REASONS: ReadonlySet<string> = new Set(["eof", "error", "stop", "quit", "redirect"]);

/**
 * One long-lived mpv process in idle mode, driven over its JSON IPC socket.
 *
 * Keeping the process alive between tracks removes the spawn/connect race the old
 * one-process-per-track design had, and lets mpv itself tell us (via `end-file`) why a file
 * stopped instead of us guessing from an exit code.
 */
export class Mpv implements AudioEngine {
  private proc: ChildProcess | null = null;
  private socket: net.Socket | null = null;
  private buffer = "";
  private requestId = 0;
  private pending = new Map<number, Pending>();
  private pendingLoad: PendingLoad | null = null;
  private listeners = new Set<(event: EngineEvent) => void>();
  private recentLogs: string[] = [];
  private backoffMs = 500;
  private restartTimer: Timer | null = null;
  private stopping = false;
  private waiters: Array<() => void> = [];
  connected = false;

  onEvent(listener: (event: EngineEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(event: EngineEvent) {
    for (const listener of this.listeners) {
      try {
        listener(event);
      } catch (err) {
        log.error("listener threw:", err);
      }
    }
  }

  start(): void {
    this.stopping = false;
    void this.launch();
  }

  // ── process supervision ──────────────────────────────────────────────────────────────────

  private async launch(): Promise<void> {
    if (this.stopping || this.proc) return;
    const { socket } = config.mpv;

    await killOrphan(socket);
    fs.rmSync(socket, { force: true });

    const args = [
      "--idle=yes",
      "--no-video",
      "--no-config",
      "--no-terminal",
      "--audio-display=no",
      "--ytdl=no",
      "--keep-open=no",
      "--force-window=no",
      "--audio-client-name=spotosh",
      `--ao=${config.mpv.ao}`,
      `--volume=${config.mpv.initialVolume}`,
      // A stalled HTTP read must fail (and be retried by us), not hang forever.
      "--network-timeout=15",
      // mpv buffers up to 150 MiB ahead and 50 MiB behind by default. 8 MiB is still several
      // minutes of audio at YouTube bitrates, and keeps mpv small on a 1 GB host.
      "--demuxer-max-bytes=8MiB",
      "--demuxer-max-back-bytes=2MiB",
      "--msg-level=all=warn",
      `--input-ipc-server=${socket}`,
    ];

    log.info(`starting ${config.mpv.bin} (ao=${config.mpv.ao})`);
    let proc: ChildProcess;
    try {
      proc = spawn(config.mpv.bin, args, { stdio: ["ignore", "pipe", "pipe"] });
    } catch (err) {
      log.error("spawn failed:", err);
      this.scheduleRestart();
      return;
    }
    this.proc = proc;

    for (const stream of [proc.stdout, proc.stderr]) {
      stream?.setEncoding("utf8");
      stream?.on("data", (chunk: string) => {
        for (const line of chunk.split("\n")) if (line.trim()) log.warn(line.trim());
      });
    }

    proc.once("error", (err) => {
      log.error("process error:", err.message);
      this.onProcessGone(proc, null);
    });
    proc.once("exit", (code) => {
      log.warn(`exited (code ${code})`);
      this.onProcessGone(proc, code);
    });

    try {
      await this.connectSocket(proc);
    } catch (err) {
      if (this.proc === proc) {
        log.error("could not reach the IPC socket:", err instanceof Error ? err.message : err);
        proc.kill("SIGKILL");
      }
    }
  }

  private async connectSocket(proc: ChildProcess): Promise<void> {
    const deadline = Date.now() + CONNECT_TIMEOUT_MS;
    while (Date.now() < deadline) {
      if (this.proc !== proc || this.stopping) return;
      try {
        const sock = await dial(config.mpv.socket);
        if (this.proc !== proc) {
          sock.destroy();
          return;
        }
        this.attach(sock);
        return;
      } catch {
        await sleep(100);
      }
    }
    throw new Error("timed out waiting for the mpv IPC socket");
  }

  private attach(sock: net.Socket) {
    this.socket = sock;
    this.buffer = "";
    sock.setEncoding("utf8");
    sock.on("data", (chunk: string) => this.onData(chunk));
    sock.on("error", (err) => log.warn("socket error:", err.message));
    sock.on("close", () => {
      if (this.socket === sock) {
        this.socket = null;
        this.setConnected(false);
      }
    });

    for (const [id, name] of OBSERVED) this.send(["observe_property", id, name]);
    this.send(["request_log_messages", "warn"]);

    this.backoffMs = 500;
    log.info("IPC connected");
    this.setConnected(true);
    this.emit({ type: "ready" });
  }

  private setConnected(value: boolean) {
    this.connected = value;
    if (!value) return;
    const waiters = this.waiters;
    this.waiters = [];
    for (const wake of waiters) wake();
  }

  private onProcessGone(proc: ChildProcess, code: number | null) {
    if (this.proc !== proc) return; // already handled (both "error" and "exit" can fire)
    this.proc = null;
    this.socket?.destroy();
    this.socket = null;
    this.setConnected(false);
    this.failAll(new EngineDownError("mpv exited"));
    fs.rmSync(config.mpv.socket, { force: true });
    if (this.stopping) return;
    this.emit({ type: "exit", code });
    this.scheduleRestart();
  }

  private scheduleRestart() {
    if (this.stopping || this.restartTimer) return;
    const delay = this.backoffMs;
    this.backoffMs = Math.min(this.backoffMs * 2, MAX_BACKOFF_MS);
    log.warn(`restarting in ${delay}ms`);
    this.restartTimer = setTimeout(() => {
      this.restartTimer = null;
      void this.launch();
    }, delay);
  }

  private failAll(err: Error) {
    for (const [, p] of this.pending) {
      clearTimeout(p.timer);
      p.reject(err);
    }
    this.pending.clear();
    if (this.pendingLoad) {
      clearTimeout(this.pendingLoad.timer);
      this.pendingLoad.reject(err);
      this.pendingLoad = null;
    }
  }

  // ── IPC ──────────────────────────────────────────────────────────────────────────────────

  private onData(chunk: string) {
    this.buffer += chunk;
    const lines = this.buffer.split("\n");
    this.buffer = lines.pop() ?? "";
    for (const line of lines) {
      if (!line.trim()) continue;
      let message: Record<string, unknown>;
      try {
        message = JSON.parse(line) as Record<string, unknown>;
      } catch {
        continue;
      }
      this.onMessage(message);
    }
  }

  private onMessage(message: Record<string, unknown>) {
    const requestId = message.request_id;
    if (typeof requestId === "number") {
      const pending = this.pending.get(requestId);
      if (pending) {
        this.pending.delete(requestId);
        clearTimeout(pending.timer);
        if (message.error === "success") pending.resolve(message.data);
        else pending.reject(new Error(String(message.error ?? "mpv error")));
      }
      return;
    }

    switch (message.event) {
      case "file-loaded":
        this.settleLoad();
        break;
      case "end-file":
        this.onEndFile(message);
        break;
      case "property-change":
        this.onProperty(String(message.name), message.data);
        break;
      case "log-message": {
        const text = String(message.text ?? "").trim();
        if (text) {
          this.recentLogs.push(`${message.prefix}: ${text}`);
          if (this.recentLogs.length > 6) this.recentLogs.shift();
        }
        break;
      }
    }
  }

  private onEndFile(message: Record<string, unknown>) {
    const raw = String(message.reason ?? "unknown");
    const reason: EndReason = END_REASONS.has(raw) ? (raw as EndReason) : "unknown";
    const fileError = typeof message.file_error === "string" ? message.file_error : undefined;
    const detail = [fileError, ...this.recentLogs.slice(-3)].filter(Boolean).join(" | ");

    // While a load is pending, `stop`/`redirect`/`eof` describe the file we just replaced, not
    // the new one: only a real failure rejects the load.
    if (this.pendingLoad && (reason === "error" || reason === "quit" || reason === "unknown")) {
      clearTimeout(this.pendingLoad.timer);
      this.pendingLoad.reject(new Error(detail || `mpv could not play the stream (${reason})`));
      this.pendingLoad = null;
    }
    this.emit({ type: "end", reason, detail: detail || undefined });
  }

  private onProperty(name: string, data: unknown) {
    switch (name) {
      case "time-pos":
        if (typeof data === "number") this.emit({ type: "time", seconds: data });
        break;
      case "duration":
        if (typeof data === "number") this.emit({ type: "duration", seconds: data });
        break;
      case "pause":
        if (typeof data === "boolean") this.emit({ type: "pause", paused: data });
        break;
      case "paused-for-cache":
        if (typeof data === "boolean") this.emit({ type: "buffering", buffering: data });
        break;
    }
  }

  private settleLoad() {
    if (!this.pendingLoad) return;
    clearTimeout(this.pendingLoad.timer);
    this.pendingLoad.resolve();
    this.pendingLoad = null;
  }

  private send(command: unknown[]) {
    this.socket?.write(`${JSON.stringify({ command })}\n`);
  }

  private command(command: unknown[], timeoutMs = COMMAND_TIMEOUT_MS): Promise<unknown> {
    return new Promise((resolve, reject) => {
      const socket = this.socket;
      if (!this.connected || !socket) return reject(new EngineDownError("mpv is not connected"));
      const id = ++this.requestId;
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`mpv command timed out: ${String(command[0])}`));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      socket.write(`${JSON.stringify({ command, request_id: id })}\n`);
    });
  }

  private whenConnected(timeoutMs: number): Promise<void> {
    if (this.connected) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.waiters = this.waiters.filter((w) => w !== wake);
        reject(new EngineDownError());
      }, timeoutMs);
      const wake = () => {
        clearTimeout(timer);
        resolve();
      };
      this.waiters.push(wake);
    });
  }

  // ── AudioEngine ──────────────────────────────────────────────────────────────────────────

  async load(source: StreamSource, options: LoadOptions): Promise<void> {
    await this.whenConnected(CONNECT_TIMEOUT_MS);
    this.cancelPendingLoad();
    this.recentLogs = [];

    const loaded = new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pendingLoad = null;
        reject(new Error("mpv took too long to start the stream"));
        this.command(["stop"]).catch(() => {});
      }, LOAD_TIMEOUT_MS);
      this.pendingLoad = { resolve, reject, timer };
    });
    // The rejection is awaited below; this only guards the window before that await.
    loaded.catch(() => {});

    try {
      const { "User-Agent": userAgent, ...headers } = source.headers;
      await this.command(["set_property", "pause", options.paused]);
      await this.command(["set_property", "volume", options.volume]);
      await this.command(["set_property", "mute", options.muted]);
      await this.command(["set_property", "user-agent", userAgent ?? "Mozilla/5.0"]);
      await this.command([
        "set_property",
        "http-header-fields",
        Object.entries(headers).map(([key, value]) => `${key}: ${value}`),
      ]);
      await this.command(["loadfile", source.url, "replace"]);
    } catch (err) {
      this.cancelPendingLoad(err instanceof Error ? err : new Error(String(err)));
      throw err;
    }

    await loaded;

    if (options.startSeconds && options.startSeconds > 1) {
      await this.command(["seek", options.startSeconds, "absolute"]).catch((err) =>
        log.warn("resume seek failed:", err.message)
      );
    }
  }

  private cancelPendingLoad(reason: Error = new SupersededError()) {
    if (!this.pendingLoad) return;
    clearTimeout(this.pendingLoad.timer);
    this.pendingLoad.reject(reason);
    this.pendingLoad = null;
  }

  async setPause(paused: boolean) {
    await this.command(["set_property", "pause", paused]);
  }

  async seek(seconds: number) {
    await this.command(["seek", seconds, "absolute"]);
  }

  async setVolume(volume: number) {
    await this.command(["set_property", "volume", volume]);
  }

  async setMuted(muted: boolean) {
    await this.command(["set_property", "mute", muted]);
  }

  async stop() {
    this.cancelPendingLoad();
    if (!this.connected) return;
    await this.command(["stop"]);
  }

  async shutdown() {
    this.stopping = true;
    if (this.restartTimer) clearTimeout(this.restartTimer);
    this.restartTimer = null;
    this.failAll(new EngineDownError("shutting down"));
    this.send(["quit"]);
    const proc = this.proc;
    this.proc = null;
    this.socket?.destroy();
    this.socket = null;
    this.connected = false;
    if (proc) {
      const killTimer = setTimeout(() => proc.kill("SIGKILL"), 1_000);
      proc.once("exit", () => clearTimeout(killTimer));
      proc.kill("SIGTERM");
    }
    fs.rmSync(config.mpv.socket, { force: true });
  }
}

function dial(path: string): Promise<net.Socket> {
  return new Promise((resolve, reject) => {
    const sock = net.createConnection(path);
    sock.once("connect", () => {
      sock.removeAllListeners("error");
      resolve(sock);
    });
    sock.once("error", (err) => {
      sock.destroy();
      reject(err);
    });
  });
}

/** A previous server process that died hard can leave its mpv behind, still playing. */
async function killOrphan(socketPath: string): Promise<void> {
  if (!fs.existsSync(socketPath)) return;
  try {
    const sock = await dial(socketPath);
    log.warn("found a leftover mpv from a previous run, stopping it");
    sock.write(`${JSON.stringify({ command: ["quit"] })}\n`);
    await sleep(300);
    sock.destroy();
  } catch {
    // stale socket file, nothing is listening
  }
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
