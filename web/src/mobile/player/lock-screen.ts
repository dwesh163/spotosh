"use client";

import { useEffect, useRef } from "react";
import type { Remote } from "@/mobile/player/use-remote";

/**
 * The now-playing widget on the phone's lock screen (and in Control Center / the Android
 * notification shade), driven by the Media Session API.
 *
 * Phones only show that widget for a page that is itself playing audio, and the music plays on
 * the server, not here. So the phone plays a silent loop while the server plays, and the widget
 * shows the server's track, position and buttons. The buttons send the same commands as the app.
 *
 * Side effects of that loop, which is why it can be turned off in the settings: it takes the
 * phone's audio focus (it pauses another music app) and keeps the page awake while it plays,
 * which is also what keeps the widget up to date with the server.
 */
export function useLockScreenWidget(remote: Remote, enabled: boolean) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const latest = useRef(remote);
  latest.current = remote;

  const { current, wantsPlay, positionMs, durationMs } = remote;
  const shouldPlay = enabled && !!current && wantsPlay;
  const shouldPlayRef = useRef(shouldPlay);
  shouldPlayRef.current = shouldPlay;

  // One silent audio element for the lifetime of the app.
  useEffect(() => {
    if (!enabled || !("mediaSession" in navigator)) return;
    const audio = document.createElement("audio");
    audio.loop = true;
    audio.preload = "auto";
    audio.setAttribute("playsinline", "");
    audio.setAttribute("aria-hidden", "true");
    audio.style.display = "none";
    const url = URL.createObjectURL(silentWav(60));
    audio.src = url;
    document.body.appendChild(audio);
    audioRef.current = audio;

    // A phone only lets a page start audio from a tap. The first tap anywhere unlocks the element;
    // after that it can follow the server on its own.
    const unlock = () => {
      audio
        .play()
        .then(() => {
          if (!shouldPlayRef.current) audio.pause();
        })
        .catch(() => {});
    };
    const onTap = () => {
      if (shouldPlayRef.current || audio.dataset.unlocked !== "1") {
        audio.dataset.unlocked = "1";
        unlock();
      }
    };
    document.addEventListener("click", onTap, { capture: true });

    const session = navigator.mediaSession;
    const handlers: Array<[MediaSessionAction, MediaSessionActionHandler | null]> = [
      [
        "play",
        () => {
          void audio.play().catch(() => {});
          latest.current.send({ action: "resume" });
        },
      ],
      [
        "pause",
        () => {
          audio.pause();
          latest.current.send({ action: "pause" });
        },
      ],
      ["nexttrack", () => latest.current.skip()],
      ["previoustrack", () => latest.current.back()],
      [
        "seekto",
        (details) => {
          if (typeof details.seekTime === "number") latest.current.seek(details.seekTime);
        },
      ],
      // Without these, iOS shows ±10 s buttons instead of previous / next.
      ["seekbackward", null],
      ["seekforward", null],
    ];
    for (const [action, handler] of handlers) {
      try {
        session.setActionHandler(action, handler);
      } catch {
        // This browser does not know that action.
      }
    }

    return () => {
      document.removeEventListener("click", onTap, { capture: true });
      for (const [action] of handlers) {
        try {
          session.setActionHandler(action, null);
        } catch {
          // ignore
        }
      }
      session.metadata = null;
      session.playbackState = "none";
      audio.pause();
      audio.remove();
      URL.revokeObjectURL(url);
      audioRef.current = null;
    };
  }, [enabled]);

  // Follow the server: play the loop while it plays, pause it otherwise.
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !("mediaSession" in navigator)) return;
    navigator.mediaSession.playbackState = !current ? "none" : wantsPlay ? "playing" : "paused";
    if (shouldPlay) void audio.play().catch(() => {});
    else audio.pause();
  }, [shouldPlay, current, wantsPlay]);

  // What the widget shows.
  useEffect(() => {
    if (!enabled || !("mediaSession" in navigator) || typeof MediaMetadata === "undefined") return;
    if (!current) {
      navigator.mediaSession.metadata = null;
      return;
    }
    navigator.mediaSession.metadata = new MediaMetadata({
      title: current.title,
      artist: current.artist,
      album: current.album,
      artwork: current.artwork
        ? [{ src: current.artwork, sizes: "500x500", type: "image/jpeg" }]
        : [{ src: "/m/icon-512.png", sizes: "512x512", type: "image/png" }],
    });
  }, [enabled, current]);

  // The progress bar of the widget. The phone moves it on its own between updates.
  useEffect(() => {
    if (!enabled || !current || durationMs <= 0 || !("mediaSession" in navigator)) return;
    const duration = durationMs / 1000;
    try {
      navigator.mediaSession.setPositionState?.({
        duration,
        position: Math.min(Math.max(0, positionMs / 1000), duration),
        playbackRate: 1,
      });
    } catch {
      // Out-of-range values from a stale tick: the next one fixes it.
    }
  }, [enabled, current, positionMs, durationMs]);
}

/** `seconds` of silence as a WAV file (8 kHz, 8-bit mono: 8 KB a second). */
function silentWav(seconds: number): Blob {
  const rate = 8_000;
  const samples = rate * seconds;
  const buffer = new ArrayBuffer(44 + samples);
  const view = new DataView(buffer);
  const text = (offset: number, value: string) => {
    for (let i = 0; i < value.length; i++) view.setUint8(offset + i, value.charCodeAt(i));
  };
  text(0, "RIFF");
  view.setUint32(4, 36 + samples, true);
  text(8, "WAVE");
  text(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, rate, true);
  view.setUint32(28, rate, true); // bytes per second
  view.setUint16(32, 1, true); // block align
  view.setUint16(34, 8, true); // bits per sample
  text(36, "data");
  view.setUint32(40, samples, true);
  new Uint8Array(buffer, 44).fill(128); // 8-bit PCM is unsigned: 128 is silence
  return new Blob([buffer], { type: "audio/wav" });
}
