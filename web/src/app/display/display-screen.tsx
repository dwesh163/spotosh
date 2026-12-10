"use client";

import { Disc3 } from "lucide-react";
import { Cover } from "@/components/track/cover";
import { Avatar } from "@/components/ui/avatar";
import { usePlayer } from "@/hooks/player";
import { cn, fmtTime } from "@/lib/utils";
import { ActivityAlerts } from "./activity-alerts";

/**
 * Read-only now-playing screen for a dedicated display. `lite` drops the blurs, translucency and
 * animations: on the host's kiosk they are drawn by the CPU, which they kept busy.
 */
export function DisplayScreen({ lite }: { lite: boolean }) {
  const { state, connection } = usePlayer();
  const current = state?.current ?? null;
  const next = state?.queue[0] ?? null;
  const positionMs = state?.positionMs ?? 0;
  const durationMs = state?.durationMs || current?.durationMs || 0;
  const progress = current && durationMs > 0 ? Math.min(1, positionMs / durationMs) : 0;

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
      {!lite && current?.artwork && (
        <div
          aria-hidden
          className="absolute inset-[-10%] bg-cover bg-center pointer-events-none"
          style={{
            backgroundImage: `url(${current.artwork})`,
            filter: "blur(60px)",
            opacity: 0.35,
          }}
        />
      )}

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
                lite ? "bg-card" : "bg-white/10"
              )}
            >
              <Avatar adder={current.addedBy} className="h-[5vmin] w-[5vmin] text-[2.4vmin]" />
              <span className="truncate">
                Ajouté par{" "}
                <span className="text-foreground font-semibold">{current.addedBy.name}</span>
              </span>
            </p>
          )}

          <div className="mt-[2vmin]">
            <div className="h-[1.2vmin] rounded-full bg-muted-2 overflow-hidden">
              <div
                className={cn(
                  "h-full bg-accent rounded-full",
                  !lite && "transition-[width] duration-500 ease-linear"
                )}
                style={{ width: `${progress * 100}%` }}
              />
            </div>
            <div className="flex justify-between text-[2.6vmin] text-muted font-mono mt-[1vmin]">
              <span>{fmtTime(current ? positionMs : 0)}</span>
              <span>{fmtTime(current ? durationMs : 0)}</span>
            </div>
          </div>
        </div>
      </section>

      <section
        className={cn(
          "relative shrink-0 flex items-center gap-[3vmin] rounded-[2.5vmin] p-[2.5vmin]",
          lite ? "bg-card" : "bg-black/35 backdrop-blur-md"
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
