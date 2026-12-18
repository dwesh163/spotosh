import { config } from "./config.ts";
import { loadHistory, saveHistory } from "./history.ts";
import { createApp } from "./http/app.ts";
import { EventHub } from "./http/events.ts";
import { logger } from "./log.ts";
import { Mpv } from "./player/mpv.ts";
import { Player } from "./player/player.ts";
import { YtdlpResolver } from "./player/resolver.ts";
import { SponsorBlock } from "./player/sponsorblock.ts";
import { FileVideoIds } from "./player/video-ids.ts";
import { scheduleYtdlpUpdates } from "./player/ytdlp.ts";

const log = logger("server");
const bootedAt = Date.now();

const videoIds = new FileVideoIds(config.videoIdsFile);
const resolver = new YtdlpResolver(videoIds);
const player = new Player({
  engine: new Mpv(),
  resolver,
  segments: new SponsorBlock(),
  history: { load: loadHistory, save: saveHistory },
});
const hub = new EventHub(player);

player.start();
scheduleYtdlpUpdates();
void resolver.warmup();

const server = Bun.serve(createApp(player, hub, bootedAt));
log.info(`🎵 listening on :${server.port} (data in ${config.dataDir})`);

let stopping = false;
async function shutdown(signal: string) {
  if (stopping) return;
  stopping = true;
  log.info(`${signal} received, shutting down`);
  await server.stop(true);
  await player.shutdown();
  videoIds.flush();
  process.exit(0);
}
process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));

// A bug in one request must never take the jukebox down.
process.on("uncaughtException", (err) => log.error("uncaught exception:", err));
process.on("unhandledRejection", (err) => log.error("unhandled rejection:", err));
