import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { FileVideoIds, videoIdKey } from "./video-ids.ts";

const track = (trackId: number, title = `Title ${trackId}`) => ({
  trackId,
  artist: "Artist",
  title,
});

let dir: string;
let file: string;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "spotosh-video-ids-"));
  file = path.join(dir, "video-ids.json");
});

afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

describe("FileVideoIds", () => {
  test("remembers a video per track and keeps it across restarts", () => {
    const ids = new FileVideoIds(file);
    ids.set(track(1), "aaa");
    ids.flush();

    const reloaded = new FileVideoIds(file);
    expect(reloaded.get(track(1))).toBe("aaa");
    expect(reloaded.get(track(2))).toBeUndefined();
  });

  test("a new video for the same track replaces the old one", () => {
    const ids = new FileVideoIds(file);
    ids.set(track(1), "aaa");
    ids.set(track(1), "bbb");
    expect(ids.get(track(1))).toBe("bbb");
  });

  test("drops the least recently used tracks past the cap", () => {
    const ids = new FileVideoIds(file, 2);
    ids.set(track(1), "aaa");
    ids.set(track(2), "bbb");
    ids.get(track(1)); // 1 is now more recent than 2
    ids.set(track(3), "ccc");
    expect(ids.get(track(1))).toBe("aaa");
    expect(ids.get(track(2))).toBeUndefined();
    expect(ids.get(track(3))).toBe("ccc");
  });

  test("starts empty from a missing or broken file", () => {
    expect(new FileVideoIds(file).get(track(1))).toBeUndefined();
    fs.writeFileSync(file, "{not json");
    expect(new FileVideoIds(file).get(track(1))).toBeUndefined();
  });

  test("keys by Deezer id, or by artist and title without one", () => {
    expect(videoIdKey(track(42, "A"))).toBe(videoIdKey(track(42, "B")));
    expect(videoIdKey(track(0, "Song"))).toBe(
      videoIdKey({ trackId: 0, artist: "ARTIST", title: "song" })
    );
    expect(videoIdKey(track(0, "Song"))).not.toBe(videoIdKey(track(0, "Other")));
  });
});
