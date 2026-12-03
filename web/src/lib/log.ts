import fs from "node:fs";
import path from "node:path";
import { format } from "node:util";

const LOG_FILE = process.env.LOG_FILE ?? path.resolve("logs", "web.log");

let stream: fs.WriteStream | null = null;
try {
  fs.mkdirSync(path.dirname(LOG_FILE), { recursive: true });
  stream = fs.createWriteStream(LOG_FILE, { flags: "a" });
  stream.on("error", (err) => {
    console.error("[log] write failed:", err.message);
    stream = null;
  });
} catch (e) {
  console.error(`[log] cannot open ${LOG_FILE}:`, e);
}

function write(level: "INFO" | "ERROR", args: unknown[]) {
  const line = format(...args);
  if (level === "ERROR") console.error(line);
  else console.log(line);
  stream?.write(`${new Date().toISOString()} ${level} ${line}\n`);
}

export const log = (...args: unknown[]) => write("INFO", args);
export const logError = (...args: unknown[]) => write("ERROR", args);
