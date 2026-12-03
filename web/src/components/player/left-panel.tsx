"use client";

import { useCallback } from "react";
import { Artwork } from "@/components/player/artwork";
import { PlayerControls } from "@/components/player/controls";
import { Progress } from "@/components/player/progress";
import { StatusLine } from "@/components/player/status";
import { TrackInfo } from "@/components/player/track-info";
import { VolumeControl } from "@/components/player/volume";
import { useControls } from "@/hooks/controls";
import { usePlayer } from "@/hooks/player";

export const LeftPanel = () => {
  const { state, connection } = usePlayer();
  const { send } = useControls();

  const current = state?.current ?? null;
  const loading = state?.status === "loading";
  const queued = state?.queue.length ?? 0;

  const togglePlay = useCallback(() => {
    if (!state) return;
    // Idle with a queue: "play" starts it. Otherwise it follows what the user last asked for.
    send({ action: !state.current || state.paused ? "resume" : "pause" });
  }, [send, state]);

  const skipNext = useCallback(() => send({ action: "skip" }), [send]);
  const skipBack = useCallback(() => send({ action: "back" }), [send]);
  const seek = useCallback((seconds: number) => send({ action: "seek", value: seconds }), [send]);
  const setVolume = useCallback((value: number) => send({ action: "volume", value }), [send]);
  const toggleMute = useCallback(
    () => send({ action: "mute", value: !state?.muted }),
    [send, state?.muted]
  );
  const dismissError = useCallback(() => send({ action: "dismiss-error" }), [send]);

  return (
    <div className="left-panel w-[380px] shrink-0 flex flex-col p-6 gap-[18px] border-r border-outline overflow-y-auto">
      <Artwork current={current} playing={state?.status === "playing"} />
      <TrackInfo current={current} />
      <Progress
        current={current}
        loading={loading}
        positionMs={state?.positionMs ?? 0}
        durationMs={state?.durationMs ?? 0}
        onSeek={seek}
      />
      <PlayerControls
        hasTrack={!!current || queued > 0}
        wantsPlay={!!current && !state?.paused}
        loading={loading}
        canSkipBack={!!state && (state.canGoBack || !!current)}
        canSkipNext={!!current || queued > 0}
        onTogglePlay={togglePlay}
        onSkipBack={skipBack}
        onSkipNext={skipNext}
      />
      <VolumeControl
        volume={state?.volume ?? 0}
        muted={state?.muted ?? false}
        onVolumeChange={setVolume}
        onToggleMute={toggleMute}
      />
      <StatusLine state={state} connection={connection} onDismissError={dismissError} />
    </div>
  );
};
