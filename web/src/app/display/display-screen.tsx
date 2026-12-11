"use client";

import {
  Disc3,
  Loader2,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Volume1,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useCallback } from "react";
import { Cover } from "@/components/track/cover";
import { Avatar } from "@/components/ui/avatar";
import { useControls } from "@/hooks/controls";
import { usePlayer } from "@/hooks/player";
import { cn } from "@/lib/utils";
import { ActivityAlerts } from "./activity-alerts";
import { Timeline } from "./timeline";

const VOLUME_STEP = 10;

/**
 * The same Deezer cover at 16×16 (`.../500x500-000000-80-0-0.jpg` → `.../16x16-...`), for the
 * halo of the lite display; null for a cover from anywhere else.
 */
export function tinyCover(url: string): string | null {
  if (!/^https:\/\/[a-z0-9-]+\.dzcdn\.net\/images\/cover\//.test(url)) return null;
  const tiny = url.replace(/\/\d+x\d+-/, "/16x16-");
  return tiny === url ? null : tiny;
}

/**
 * Now-playing screen for a dedicated display. `lite` drops the blurs and animations: on the
 * host's kiosk they are drawn by the CPU, which they kept busy. Plain see-through colours stay,
 * as they cost next to nothing. `controls`
 * adds the transport and volume buttons; `displayKey` lets the kiosk use them without a session.
 */
export function DisplayScreen({
  lite,
  controls,
  displayKey,
}: {
  lite: boolean;
  controls: boolean;
  displayKey?: string;
}) {
  const { state, connection } = usePlayer();
  const current = state?.current ?? null;
  const next = state?.queue[0] ?? null;
  const positionMs = state?.positionMs ?? 0;
  const durationMs = state?.durationMs || current?.durationMs || 0;
  const { send } = useControls(displayKey);
  const seek = useCallback((seconds: number) => send({ action: "seek", value: seconds }), [send]);

  const label = current
    ? state?.status === "loading"
      ? "Chargement…"
      : state?.paused
        ? "En pause"
        : "En cours"
    : connection === "live"
      ? "Rien en lecture"
      : "Connexion…";

  return (
    <div className="relative h-[100dvh] w-screen overflow-hidden bg-bg font-display text-foreground flex flex-col p-[4vmin] gap-[4vmin]">
      {current?.artwork &&
        (lite ? (
          // No blur filter on the kiosk, which draws on the CPU: a tiny cover stretched over the
          // screen is soft enough, and costs one scaling. Only Deezer covers come in that size.
          tinyCover(current.artwork) && (
            <div
              aria-hidden
              className="absolute inset-0 bg-cover bg-center pointer-events-none opacity-35"
              style={{ backgroundImage: `url(${tinyCover(current.artwork)})` }}
            />
          )
        ) : (
          <div
            aria-hidden
            className="absolute inset-[-10%] bg-cover bg-center pointer-events-none"
            style={{
              backgroundImage: `url(${current.artwork})`,
              filter: "blur(60px)",
              opacity: 0.35,
            }}
          />
        ))}

      <section className="relative flex-1 min-h-0 flex items-center gap-[5vmin] portrait:flex-col portrait:justify-center portrait:text-center">
        <div className="relative h-full max-h-full aspect-square portrait:h-auto portrait:w-full portrait:max-w-[70vh] rounded-[3vmin] overflow-hidden bg-card shrink-0 shadow-2xl">
          {current ? (
            <Cover
              key={current.id}
              src={current.artwork}
              alt={current.album || current.title}
              iconSize={96}
              className={cn(
                "absolute inset-0 w-full h-full object-cover",
                !lite && "animate-pop-in"
              )}
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center text-muted">
              <Disc3 className="w-1/3 h-1/3" strokeWidth={1} />
            </div>
          )}
        </div>

        <div className="min-w-0 flex-1 portrait:flex-none portrait:w-full flex flex-col justify-center gap-[2vmin]">
          <p className="text-[2.6vmin] font-mono uppercase tracking-[0.2em] text-accent">{label}</p>
          <h1
            key={current?.id}
            className={cn(
              "text-[8vmin] font-extrabold leading-[1.05] line-clamp-2 break-words",
              !lite && "animate-fade-up"
            )}
          >
            {current?.title ?? "—"}
          </h1>
          <p className="text-[4.5vmin] text-muted truncate">{current?.artist ?? ""}</p>
          {current?.addedBy && (
            <p
              className={cn(
                "self-start portrait:self-center max-w-full flex items-center gap-[1.4vmin] rounded-full py-[0.8vmin] pl-[0.8vmin] pr-[2.4vmin] text-[2.6vmin] text-muted",
                lite ? "bg-card/60" : "bg-white/10"
              )}
            >
              <Avatar adder={current.addedBy} className="h-[5vmin] w-[5vmin] text-[2.4vmin]" />
              <span className="truncate">
                Ajouté par{" "}
                <span className="text-foreground font-semibold">{current.addedBy.name}</span>
              </span>
            </p>
          )}

          <Timeline
            // Its own key: a new track starts from its position, not from a pending seek.
            key={`timeline-${current?.id ?? "idle"}`}
            lite={lite}
            seekable={controls && !!current && state?.status !== "loading"}
            positionMs={current ? positionMs : 0}
            durationMs={current ? durationMs : 0}
            onSeek={seek}
          />

          {controls && <DisplayControls lite={lite} displayKey={displayKey} />}
        </div>
      </section>

      <section
        className={cn(
          "relative shrink-0 flex items-center gap-[3vmin] rounded-[2.5vmin] p-[2.5vmin]",
          lite ? "bg-card/60" : "bg-black/35 backdrop-blur-md"
        )}
      >
        <span className="text-[2.6vmin] font-mono uppercase tracking-[0.2em] text-muted shrink-0">
          Ensuite
        </span>
        {next ? (
          <>
            <Cover
              src={next.artwork}
              alt={next.album || next.title}
              iconSize={32}
              className="h-[11vmin] w-[11vmin] rounded-[1.5vmin] object-cover shrink-0"
            />
            <div key={next.id} className={cn("min-w-0 flex-1", !lite && "animate-fade-up")}>
              <p className="text-[4.2vmin] font-bold leading-tight truncate">{next.title}</p>
              <p className="text-[3.2vmin] text-muted truncate">{next.artist}</p>
            </div>
            {next.addedBy && (
              <div className="shrink-0 flex items-center gap-[1.6vmin] pl-[2vmin]">
                <div className="text-right">
                  <p className="text-[2vmin] font-mono uppercase tracking-[0.2em] text-muted">
                    Ajouté par
                  </p>
                  <p className="text-[3vmin] font-semibold max-w-[30vmin] truncate">
                    {next.addedBy.name}
                  </p>
                </div>
                <Avatar adder={next.addedBy} className="h-[7vmin] w-[7vmin] text-[3vmin]" />
              </div>
            )}
          </>
        ) : (
          <p className="text-[3.6vmin] text-muted">File d'attente vide</p>
        )}
      </section>

      <ActivityAlerts lite={lite} />
    </div>
  );
}

/** Big touch targets: previous, play/pause, next, then volume down, mute and up. */
function DisplayControls({ lite, displayKey }: { lite: boolean; displayKey?: string }) {
  const { state } = usePlayer();
  const { send } = useControls(displayKey);

  const current = state?.current ?? null;
  const queued = state?.queue.length ?? 0;
  const wantsPlay = !!current && !state?.paused;
  const loading = state?.status === "loading";
  const volume = state?.volume ?? 0;
  const muted = state?.muted ?? false;

  const button = cn(
    "flex items-center justify-center rounded-[2.5vmin] text-foreground disabled:opacity-30",
    "h-[10vmin] w-[10vmin] [&_svg]:h-[4.5vmin] [&_svg]:w-[4.5vmin]",
    lite ? "bg-card/60" : "bg-black/35 backdrop-blur-md active:scale-95 transition-transform"
  );
  const VolumeIcon = muted || volume === 0 ? VolumeX : volume < 50 ? Volume1 : Volume2;

  return (
    <div className="mt-[2vmin] flex flex-col items-center gap-[2vmin]">
      <div className="flex items-center gap-[2.5vmin]">
        <button
          type="button"
          className={button}
          onClick={() => send({ action: "back" })}
          disabled={!state || !(state.canGoBack || current)}
          aria-label="Précédent"
        >
          <SkipBack />
        </button>
        <button
          type="button"
          className={cn(
            button,
            "h-[13vmin] w-[13vmin] rounded-[3.25vmin] bg-accent/85 text-black [&_svg]:h-[6vmin] [&_svg]:w-[6vmin]"
          )}
          onClick={() => send({ action: !current || state?.paused ? "resume" : "pause" })}
          disabled={!current && queued === 0}
          aria-label={wantsPlay ? "Pause" : "Lecture"}
        >
          {loading && wantsPlay ? (
            <Loader2 className="animate-spin-slow" />
          ) : wantsPlay ? (
            <Pause />
          ) : (
            <Play />
          )}
        </button>
        <button
          type="button"
          className={button}
          onClick={() => send({ action: "skip" })}
          disabled={!current && queued === 0}
          aria-label="Suivant"
        >
          <SkipForward />
        </button>
      </div>

      <div className="relative flex items-center gap-[1.5vmin]">
        <button
          type="button"
          className={button}
          onClick={() => send({ action: "volume", value: Math.max(0, volume - VOLUME_STEP) })}
          disabled={!state || volume === 0}
          aria-label="Baisser le volume"
        >
          <span className="text-[5vmin] font-bold leading-none">−</span>
        </button>
        <button
          type="button"
          className={button}
          onClick={() => send({ action: "mute", value: !muted })}
          disabled={!state}
          aria-label={muted ? "Rétablir le son" : "Couper le son"}
        >
          <VolumeIcon />
        </button>
        <button
          type="button"
          className={button}
          onClick={() => send({ action: "volume", value: Math.min(100, volume + VOLUME_STEP) })}
          disabled={!state || volume === 100}
          aria-label="Monter le volume"
        >
          <span className="text-[5vmin] font-bold leading-none">+</span>
        </button>
        {/* Out of the flow, so that the buttons stay centred under play/pause. */}
        <span className="absolute left-full ml-[1.5vmin] text-[2.6vmin] font-mono text-muted">
          {muted ? "—" : `${Math.round(volume)}%`}
        </span>
      </div>
    </div>
  );
}
