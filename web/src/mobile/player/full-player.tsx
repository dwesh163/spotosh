"use client";

import {
  ArrowUpRight,
  ChevronDown,
  CirclePlus,
  Dices,
  Disc3,
  ListMusic,
  Loader2,
  Pause,
  Play,
  Radio,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { useMobile } from "@/mobile/context";
import { mobileHref } from "@/mobile/lib/links";
import { Scrubber } from "@/mobile/player/scrubber";
import type { Remote } from "@/mobile/player/use-remote";
import { VolumeSlider } from "@/mobile/player/volume";
import { Art } from "@/mobile/ui/art";
import { PlayerErrorCard } from "@/mobile/ui/notice";

const VOLUME_IDLE_MS = 4_000;

/** Room taken by everything under the cover; the cover gets what is left of the height. */
const BELOW_ART_PX = 340;

const IconButton = ({
  label,
  onClick,
  disabled,
  children,
  className,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  children: React.ReactNode;
  className?: string;
}) => (
  <button
    type="button"
    onClick={onClick}
    disabled={disabled}
    aria-label={label}
    title={label}
    className={cn(
      "m-press w-11 h-11 rounded-full flex items-center justify-center text-[var(--m-ink)]",
      className
    )}
  >
    {children}
  </button>
);

/** The dark now-playing screen revealed under the page (reference: first screenshot). */
export const FullPlayer = ({ remote, open }: { remote: Remote; open: boolean }) => {
  const { navigate, closePlayer } = useMobile();
  const { state, connection, current, loading, wantsPlay, hasTrack } = remote;
  const [showVolume, setShowVolume] = useState(false);
  const volumeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const keepVolumeOpen = useCallback(() => {
    clearTimeout(volumeTimer.current);
    volumeTimer.current = setTimeout(() => setShowVolume(false), VOLUME_IDLE_MS);
  }, []);
  useEffect(() => () => clearTimeout(volumeTimer.current), []);
  useEffect(() => {
    if (!open) setShowVolume(false);
  }, [open]);

  const error = state?.status === "idle" ? state.error : null;
  const playing = state?.status === "playing";
  const seekable = !!current && !loading && remote.durationMs > 0;

  let status: { text: string; warn: boolean };
  if (connection !== "live" || !state) {
    status = { text: connection === "connecting" ? "Connexion…" : "Reconnexion…", warn: true };
  } else if (!state.engineConnected) {
    status = { text: "Le moteur audio redémarre…", warn: true };
  } else if (state.buffering) {
    status = { text: "Mise en mémoire…", warn: false };
  } else {
    status = {
      text: `${state.listeners} à l'écoute`,
      warn: false,
    };
  }

  return (
    <div className="h-full flex flex-col px-7 pb-[calc(var(--m-safe-bottom)+14px)]">
      <div className="flex justify-center pt-2.5 pb-1 shrink-0">
        <button
          type="button"
          onClick={closePlayer}
          aria-label="Fermer le lecteur"
          className="h-6 w-16 flex items-center justify-center"
        >
          <span className="m-grabber" />
        </button>
      </div>

      <div className="flex-1 min-h-0 flex items-center justify-center py-3">
        <div
          className="m-art-breathe relative aspect-square rounded-[22px] overflow-hidden bg-[var(--m-dark-2)]"
          style={{
            width: `min(100%, calc(100dvh - var(--m-safe-top) - var(--m-strip) - var(--m-safe-bottom) - ${BELOW_ART_PX}px))`,
            transform: current && !playing ? "scale(0.88)" : "scale(1)",
            boxShadow: playing ? "0 24px 60px rgb(0 0 0 / 0.55)" : "0 10px 30px rgb(0 0 0 / 0.35)",
          }}
        >
          {current ? (
            <Art
              key={current.id}
              src={current.artwork}
              alt={current.album || current.title}
              dark
              iconSize={64}
              className="absolute inset-0 w-full h-full m-fade-in"
            />
          ) : (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-[var(--m-on-dark-2)]">
              <Disc3 size={64} strokeWidth={1} />
              <span className="text-[14px]">Rien en lecture</span>
            </div>
          )}
        </div>
      </div>

      <div className="shrink-0 flex items-end gap-3">
        <div className="flex-1 min-w-0">
          {current ? (
            <>
              <p
                key={current.id}
                className="text-[22px] font-bold tracking-[-0.02em] leading-tight truncate m-fade-in"
              >
                {current.title}
              </p>
              <button
                type="button"
                onClick={() => navigate(mobileHref.artist(current.artist))}
                className="block max-w-full text-left text-[17px] text-[var(--m-on-dark-2)] truncate mt-0.5"
              >
                {current.artist}
              </button>
            </>
          ) : (
            <>
              <p className="text-[22px] font-bold tracking-[-0.02em] leading-tight">
                {hasTrack ? "Prêt à jouer" : "Rien en lecture"}
              </p>
              <p className="text-[17px] text-[var(--m-on-dark-2)] mt-0.5">
                {hasTrack ? "Appuie sur lecture" : "Ajoute un titre pour commencer"}
              </p>
            </>
          )}
        </div>
        <IconButton label="Ajouter des titres" onClick={() => navigate(mobileHref.search)}>
          <CirclePlus size={26} strokeWidth={1.6} />
        </IconButton>
      </div>

      {error && (
        <div className="shrink-0 mt-3">
          <PlayerErrorCard error={error} onDismiss={remote.dismissError} dark />
        </div>
      )}

      <div className="shrink-0 mt-3">
        <Scrubber
          trackKey={current?.id ?? "idle"}
          positionMs={remote.positionMs}
          durationMs={remote.durationMs}
          seekable={seekable}
          loading={loading}
          onSeek={remote.seek}
        />
      </div>

      <div className="shrink-0 mt-3 flex items-center justify-between">
        <IconButton label="File d'attente" onClick={() => navigate(mobileHref.queue)}>
          <ListMusic size={22} strokeWidth={1.8} />
        </IconButton>
        <IconButton
          label="Précédent"
          onClick={remote.back}
          disabled={!remote.canGoBack}
          className="w-14 h-14"
        >
          <SkipBack size={30} fill="currentColor" strokeWidth={1.5} />
        </IconButton>
        <button
          type="button"
          onClick={remote.togglePlay}
          disabled={!hasTrack}
          aria-label={wantsPlay ? "Pause" : "Lecture"}
          className="m-press w-[74px] h-[74px] rounded-full bg-[var(--m-accent)] text-[var(--m-on-accent)] flex items-center justify-center"
        >
          {loading && wantsPlay ? (
            <Loader2 size={28} className="m-spin" />
          ) : wantsPlay ? (
            <Pause size={30} fill="currentColor" strokeWidth={0} />
          ) : (
            <Play size={30} fill="currentColor" strokeWidth={0} className="ml-1" />
          )}
        </button>
        <IconButton
          label="Suivant"
          onClick={remote.skip}
          disabled={!remote.canSkip}
          className="w-14 h-14"
        >
          <SkipForward size={30} fill="currentColor" strokeWidth={1.5} />
        </IconButton>
        <IconButton label="La roue" onClick={() => navigate(mobileHref.spin)}>
          <Dices size={22} strokeWidth={1.8} />
        </IconButton>
      </div>

      <div className="shrink-0 mt-4 h-11 flex items-center">
        {showVolume ? (
          <div className="w-full m-fade-in">
            <VolumeSlider
              volume={state?.volume ?? 0}
              muted={state?.muted ?? false}
              onVolume={remote.volume}
              onMute={(muted) => {
                keepVolumeOpen();
                remote.mute(muted);
              }}
              onActivity={keepVolumeOpen}
              trailing={
                <button
                  type="button"
                  onClick={() => setShowVolume(false)}
                  aria-label="Masquer le volume"
                  className="m-press w-9 h-9 -mr-2 flex items-center justify-center text-[var(--m-on-dark-2)]"
                >
                  <ChevronDown size={20} />
                </button>
              }
            />
          </div>
        ) : (
          <div className="w-full flex items-center justify-between">
            <IconButton
              label="Volume"
              onClick={() => {
                setShowVolume(true);
                keepVolumeOpen();
              }}
              className="-ml-2.5 text-[var(--m-on-dark-2)]"
            >
              {state?.muted || state?.volume === 0 ? (
                <VolumeX size={21} strokeWidth={1.8} />
              ) : (
                <Volume2 size={21} strokeWidth={1.8} />
              )}
            </IconButton>
            <p
              className={cn(
                "flex items-center gap-1.5 text-[13px] font-medium",
                status.warn ? "text-[#ffb347]" : "text-[var(--m-on-dark-2)]"
              )}
              aria-live="polite"
            >
              <Radio size={16} strokeWidth={1.8} />
              {status.text}
            </p>
            <IconButton
              label={current ? `Voir ${current.artist}` : "Voir l'artiste"}
              onClick={() => current && navigate(mobileHref.artist(current.artist))}
              disabled={!current}
              className="-mr-2.5 text-[var(--m-on-dark-2)]"
            >
              <ArrowUpRight size={22} strokeWidth={1.8} />
            </IconButton>
          </div>
        )}
      </div>
    </div>
  );
};
