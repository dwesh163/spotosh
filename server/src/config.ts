import os from "node:os";
import path from "node:path";

function int(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw === "") return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value)) throw new Error(`Invalid environment variable ${name}: "${raw}"`);
  return value;
}

const dataDir = process.env.DATA_DIR ?? path.resolve("data");

// yt-dlp needs a JavaScript runtime to solve YouTube's signature challenges. The server's own
// runtime is always present, so it is the one we hand over (no separate node install needed).
const jsRuntime = `${process.versions.bun ? "bun" : "node"}:${process.execPath}`;

export const config = {
  port: int("PORT", 4000),
  dataDir,
  logFile: process.env.LOG_FILE ?? path.join(dataDir, "logs", "server.log"),
  historyFile: path.join(dataDir, "history.json"),
  maxQueue: 1000,
  maxHistory: 50,
  mpv: {
    bin: process.env.MPV_BIN ?? "mpv",
    // The trailing comma lets mpv fall back to any other output when these two fail.
    ao: process.env.MPV_AO ?? "pulse,alsa,",
    socket: process.env.MPV_SOCKET ?? path.join(os.tmpdir(), "spotosh-mpv.sock"),
    initialVolume: int("MPV_INITIAL_VOLUME", 80),
  },
  ytdlp: {
    bin: process.env.YTDLP_BIN ?? "yt-dlp",
    jsRuntime,
    cacheDir: path.join(dataDir, "yt-dlp-cache"),
    cookiesFile: process.env.YTDLP_COOKIES_FILE || undefined,
    autoUpdate: process.env.YTDLP_AUTO_UPDATE !== "false",
    concurrency: 2,
  },
} as const;
