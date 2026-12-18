"use client";

import { useCallback, useMemo } from "react";
import { useControls } from "@/hooks/controls";
import { usePlayer } from "@/hooks/player";

/** The player as the mobile screens use it: live state, what it means, and the commands. */
export const useRemote = () => {
  const { state, connection } = usePlayer();
  const { send } = useControls();

  const current = state?.current ?? null;
  const queued = state?.queue.length ?? 0;
  const loading = state?.status === "loading";

  const togglePlay = useCallback(() => {
    if (!state) return;
    // Idle with a queue: "play" starts it. Otherwise it follows what the user last asked for.
    send({ action: !state.current || state.paused ? "resume" : "pause" });
  }, [send, state]);

  const actions = useMemo(
    () => ({
      skip: () => send({ action: "skip" }),
      back: () => send({ action: "back" }),
      seek: (seconds: number) => send({ action: "seek", value: seconds }),
      volume: (value: number) => send({ action: "volume", value }),
      mute: (value: boolean) => send({ action: "mute", value }),
      dismissError: () => send({ action: "dismiss-error" }),
    }),
    [send]
  );

  return {
    state,
    connection,
    send,
    current,
    queued,
    loading,
    /** Something is current, or waiting in the queue. */
    hasTrack: !!current || queued > 0,
    /** The user wants it playing (it may still be loading). */
    wantsPlay: !!current && !state?.paused,
    canGoBack: !!state && (state.canGoBack || !!current),
    canSkip: !!current || queued > 0,
    positionMs: state?.positionMs ?? 0,
    durationMs: state?.durationMs || current?.durationMs || 0,
    togglePlay,
    ...actions,
  };
};

export type Remote = ReturnType<typeof useRemote>;
