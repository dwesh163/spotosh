"use client";

import {
  ArrowRight,
  Clock,
  Disc3,
  ListMusic,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Sparkles,
} from "lucide-react";
import { useCallback, useState } from "react";
import { toast } from "sonner";
import { addTracks } from "@/actions/queue";
import { GENRE_PRESETS } from "@/constants/genres";
import { useMutation } from "@/hooks/mutation";
import { useRecommendations } from "@/hooks/recommendations";
import { getJson } from "@/lib/fetcher";
import { cn } from "@/lib/utils";
import { useMobile } from "@/mobile/context";
import { toneOf } from "@/mobile/genres";
import { mobileHref, plural } from "@/mobile/lib/links";
import { useRemote } from "@/mobile/player/use-remote";
import { AddButton } from "@/mobile/ui/add-button";
import { CoverCard, RailSkeleton, Section } from "@/mobile/ui/cards";
import { CircleButton, LiveDot, ScreenHeader } from "@/mobile/ui/header";
import { PlayerErrorCard } from "@/mobile/ui/notice";
import type { GenrePreset, Track } from "@/types/music";

/** Home: what is coming, suggestions, one-tap genres, the wheel and what was played. */
export const MobileHome = () => {
  const { navigate, openSettings } = useMobile();
  const remote = useRemote();
  const { state } = remote;
  const recs = useRecommendations(state);
  const { run: add } = useMutation(addTracks);
  const [presetLoading, setPresetLoading] = useState<number | null>(null);

  const addOne = useCallback(
    async (track: Track) => (await add({ tracks: [track], mode: "append" })).ok,
    [add]
  );

  const addPreset = useCallback(
    async (preset: GenrePreset) => {
      const id = preset.genreId ?? preset.playlistId;
      if (id == null || presetLoading != null) return;
      setPresetLoading(id);
      try {
        const kind = preset.genreId != null ? "genre" : "playlist";
        const tracks = await getJson<Track[]>(`/api/${kind}?id=${id}`);
        if (tracks.length === 0) {
          toast.info(`Aucun titre trouvé pour ${preset.label}`);
          return;
        }
        const result = await add({ tracks, mode: "append" });
        if (result.ok)
          toast.success(
            `${preset.label} : ${plural(tracks.length, "titre ajouté", "titres ajoutés")}`
          );
      } catch {
        toast.error(`Impossible de charger ${preset.label}. Réessaie dans un instant.`);
      } finally {
        setPresetLoading(null);
      }
    },
    [add, presetLoading]
  );

  const queue = state?.queue ?? [];
  const error = state?.status === "idle" ? state.error : null;
  const recent = state?.recent ?? [];

  return (
    <div>
      <ScreenHeader
        back={false}
        leading={
          <span className="w-10 h-10 rounded-[11px] bg-[var(--m-accent)] flex items-center justify-center">
            <Disc3 size={19} color="#000" aria-hidden />
          </span>
        }
        title="Spotosh"
        subtitle={
          state ? (
            <>
              <span>{plural(queue.length, "titre à suivre", "titres à suivre")}</span>
              <LiveDot>{state.listeners} à l'écoute</LiveDot>
            </>
          ) : (
            <span className="m-skeleton h-4 w-40 rounded-md inline-block" />
          )
        }
        actions={
          <>
            <CircleButton label="Rechercher" onClick={() => navigate(mobileHref.search)}>
              <Search size={18} strokeWidth={2.2} />
            </CircleButton>
            <CircleButton label="Réglages" onClick={openSettings}>
              <SlidersHorizontal size={18} strokeWidth={2.2} />
            </CircleButton>
          </>
        }
      />

      {error && (
        <div className="px-5 -mt-1 mb-2">
          <PlayerErrorCard error={error} onDismiss={remote.dismissError} />
        </div>
      )}

      <button
        type="button"
        onClick={() => navigate(mobileHref.search)}
        className="m-press mx-5 w-[calc(100%-40px)] h-12 rounded-[14px] bg-[var(--m-fill)] text-[var(--m-ink-2)] flex items-center gap-2.5 px-4 text-[16px] text-left"
      >
        <Search size={18} />
        Titres, artistes, albums
      </button>

      <Section
        icon={<ListMusic size={15} />}
        title="À suivre"
        note={queue.length > 0 ? "dans la file" : undefined}
        trailing={
          queue.length > 0 && (
            <span className="text-[15px] font-semibold tabular-nums">{queue.length}</span>
          )
        }
        onMore={() => navigate(mobileHref.queue)}
      >
        {!state ? (
          <RailSkeleton />
        ) : queue.length === 0 ? (
          <div className="px-5">
            <button
              type="button"
              onClick={() => navigate(mobileHref.search)}
              className="m-press w-full rounded-[22px] border-[1.5px] border-dashed border-[var(--m-fill-2)] px-5 py-6 text-left"
            >
              <p className="text-[16px] font-semibold text-[var(--m-ink)]">La file est vide</p>
              <p className="text-[14px] text-[var(--m-ink-2)] mt-1">
                Cherche un titre ou touche une ambiance plus bas.
              </p>
            </button>
          </div>
        ) : (
          <div className="m-rail">
            {queue.slice(0, 15).map((item, i) => (
              <CoverCard
                key={item.id}
                artwork={item.artwork}
                title={item.title}
                subtitle={item.artist}
                badge={i + 1}
                onOpen={() => navigate(mobileHref.queue)}
              />
            ))}
          </div>
        )}
      </Section>

      <Section
        icon={<Sparkles size={15} />}
        title="Pour toi"
        note="d'après l'écoute"
        trailing={
          <button
            type="button"
            onClick={recs.refresh}
            disabled={!recs.canRefresh || recs.loading}
            aria-label="Nouvelles suggestions d'après la file"
            title="Nouvelles suggestions d'après la file"
            className="m-press w-8 h-8 -mr-1 rounded-full flex items-center justify-center text-[var(--m-ink)]"
          >
            <RefreshCw size={17} className={cn(recs.loading && "m-spin")} />
          </button>
        }
      >
        {recs.failed ? (
          <p className="px-5 text-[14px] text-[var(--m-ink-2)]">
            Les suggestions sont indisponibles pour le moment.
          </p>
        ) : recs.recommendations.length > 0 ? (
          <div className="m-rail">
            {recs.recommendations.map((track) => (
              <CoverCard
                key={track.trackId}
                artwork={track.artwork}
                title={track.title}
                subtitle={track.artist}
                onOpen={() => navigate(mobileHref.artist(track.artist))}
                onDismiss={() => recs.remove(track)}
                dismissLabel={`Ignorer ${track.title}`}
                action={
                  <AddButton
                    variant="overlay"
                    label={`Ajouter ${track.title} à la file`}
                    onAdd={() => addOne(track)}
                  />
                }
              />
            ))}
          </div>
        ) : recs.loading || !state ? (
          <RailSkeleton />
        ) : (
          <p className="px-5 text-[14px] text-[var(--m-ink-2)]">
            Les suggestions arrivent dès qu'un titre a été joué.
          </p>
        )}
      </Section>

      <Section title="Ambiances" note="toute une playlist d'un coup">
        <div className="px-5 grid grid-cols-2 gap-3">
          {GENRE_PRESETS.map((preset, i) => {
            const id = preset.genreId ?? preset.playlistId;
            const loading = presetLoading === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => addPreset(preset)}
                disabled={presetLoading != null && !loading}
                aria-label={`Ajouter ${preset.label} à la file`}
                className={cn(
                  "m-press relative overflow-hidden rounded-[20px] text-left text-white p-3.5 flex flex-col justify-end",
                  i === 0 ? "col-span-2 h-[150px]" : "h-[104px]"
                )}
                style={{ background: toneOf(i) }}
              >
                <span className="absolute top-3 right-3 w-8 h-8 rounded-full bg-white/20 backdrop-blur-md flex items-center justify-center">
                  {loading ? (
                    <Loader2 size={16} className="m-spin" />
                  ) : (
                    <Plus size={17} strokeWidth={2.4} />
                  )}
                </span>
                <span
                  className={cn(
                    "font-bold tracking-[-0.02em] leading-tight drop-shadow-[0_1px_8px_rgb(0_0_0/0.3)]",
                    i === 0 ? "text-[24px]" : "text-[17px]"
                  )}
                >
                  {preset.label}
                </span>
                {i === 0 && (
                  <span className="text-[13px] text-white/80 mt-0.5">Les 50 titres du moment</span>
                )}
              </button>
            );
          })}
        </div>
      </Section>

      <div className="px-5 mt-7">
        <button
          type="button"
          onClick={() => navigate(mobileHref.spin)}
          className="m-press w-full rounded-[24px] bg-[var(--m-surface)] text-[var(--m-ink)] p-4 flex items-center gap-4 text-left"
        >
          <MiniWheel />
          <span className="flex-1 min-w-0">
            <span className="block text-[17px] font-semibold">La roue</span>
            <span className="block text-[14px] text-[var(--m-on-dark-2)] mt-0.5">
              Pas d'idée ? Laisse le hasard choisir.
            </span>
          </span>
          <ArrowRight size={20} />
        </button>
      </div>

      {recent.length > 0 && (
        <Section
          icon={<Clock size={15} />}
          title="Récemment joué"
          onMore={() => navigate(mobileHref.history)}
        >
          <div className="m-rail">
            {recent.map((item) => (
              <CoverCard
                key={`${item.id}-${item.playedAt}`}
                size={128}
                artwork={item.artwork}
                title={item.title}
                subtitle={item.artist}
                onOpen={() => navigate(mobileHref.artist(item.artist))}
                action={
                  <AddButton
                    variant="overlay"
                    label={`Rejouer ${item.title}`}
                    onAdd={() => addOne(item)}
                  />
                }
              />
            ))}
          </div>
        </Section>
      )}
    </div>
  );
};

const MiniWheel = () => (
  <svg viewBox="-50 -50 100 100" className="w-14 h-14 shrink-0" aria-hidden="true">
    {Array.from({ length: 8 }, (_, i) => {
      const a0 = (i * Math.PI) / 4;
      const a1 = ((i + 1) * Math.PI) / 4;
      const p = (a: number) => `${(Math.sin(a) * 46).toFixed(2)} ${(-Math.cos(a) * 46).toFixed(2)}`;
      return (
        <path
          // biome-ignore lint/suspicious/noArrayIndexKey: static decorative slices
          key={i}
          d={`M0 0 L${p(a0)} A46 46 0 0 1 ${p(a1)} Z`}
          fill={i === 1 ? "#b5ff47" : i % 2 === 0 ? "#2a2a36" : "#17171d"}
        />
      );
    })}
    <circle r={13} fill="#111116" />
    <circle r={6} fill="#b5ff47" />
  </svg>
);
