import fs from "node:fs";
import path from "node:path";
import { config } from "./config.ts";
import { logger } from "./log.ts";
import type { HistoryItem } from "./types.ts";

const log = logger("history");

export function loadHistory(): HistoryItem[] {
  try {
    fs.mkdirSync(config.dataDir, { recursive: true });
    const parsed: unknown = JSON.parse(fs.readFileSync(config.historyFile, "utf8"));
    if (!Array.isArray(parsed)) return [];
    // Entries saved before `addedBy` existed have none.
    return (parsed as HistoryItem[])
      .slice(0, config.maxHistory)
      .map((item) => ({ ...item, addedBy: item.addedBy ?? null }));
  } catch {
    return [];
  }
}

/** Write to a temp file then rename, so a crash mid-write can never leave a truncated history. */
export function saveHistory(history: HistoryItem[]): void {
  const tmp = `${config.historyFile}.tmp`;
  try {
    fs.mkdirSync(path.dirname(config.historyFile), { recursive: true });
    fs.writeFileSync(tmp, JSON.stringify(history), "utf8");
    fs.renameSync(tmp, config.historyFile);
  } catch (err) {
    log.error("save failed:", err instanceof Error ? err.message : err);
  }
}
