import fs from "node:fs";
import path from "node:path";
import { format } from "node:util";
import { config } from "./config.ts";

const MAX_LOG_BYTES = 5 * 1024 * 1024;

function openStream(): fs.WriteStream | null {
  try {
    fs.mkdirSync(path.dirname(config.logFile), { recursive: true });
    // One generation of history is enough: rotate on boot instead of growing forever.
    if (fs.existsSync(config.logFile) && fs.statSync(config.logFile).size > MAX_LOG_BYTES) {
      fs.renameSync(config.logFile, `${config.logFile}.1`);
    }
    const stream = fs.createWriteStream(config.logFile, { flags: "a" });
    stream.on("error", (err) => {
      console.error("[log] file write failed:", err.message);
      fileStream = null;
    });
    return stream;
  } catch (err) {
    console.error(`[log] cannot open ${config.logFile}:`, err);
    return null;
  }
}

let fileStream = openStream();

type Level = "INFO" | "WARN" | "ERROR";

function write(level: Level, scope: string, args: unknown[]) {
  const line = `[${scope}] ${format(...args)}`;
  if (level === "ERROR") console.error(line);
  else if (level === "WARN") console.warn(line);
  else console.log(line);
  fileStream?.write(`${new Date().toISOString()} ${level} ${line}\n`);
}

export function logger(scope: string) {
  return {
    info: (...args: unknown[]) => write("INFO", scope, args),
    warn: (...args: unknown[]) => write("WARN", scope, args),
    error: (...args: unknown[]) => write("ERROR", scope, args),
  };
}
