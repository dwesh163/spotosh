"use client";

import { Check, Loader2, Play, Plus, Shuffle } from "lucide-react";
import { useState } from "react";
import { addTracks } from "@/actions/queue";
import { useMutation } from "@/hooks/mutation";
import { usePlayer } from "@/hooks/player";
import { useSpin } from "@/hooks/spin";
import { cn, fmtTime } from "@/lib/utils";
import { useMobile } from "@/mobile/context";
import { mobileHref } from "@/mobile/lib/links";
import { Art } from "@/mobile/ui/art";
import { ScreenHeader } from "@/mobile/ui/header";
import type { Track, WheelSegment } from "@/types/music";

const R = 100;

const point = (deg: number, radius: number) => {
  const rad = (deg * Math.PI) / 180;
  return `${(Math.sin(rad) * radius).toFixed(3)} ${(-Math.cos(rad) * radius).toFixed(3)}`;
};

const slicePath = (from: number, to: number) =>
  `M0 0 L${point(from, R)} A${R} ${R} 0 0 1 ${point(to, R)} Z`;

/** The same wheel as the desktop's, drawn for the mobile theme. */
const LightWheel = ({
  segments,
  rotation,
  durationMs,
  landed,
  spinning,
  onSpin,
}: {
  segments: WheelSegment[];
  rotation: number;
  durationMs: number;
  landed: number | null;
  spinning: boolean;
  onSpin: () => void;
}) => {
  const slice = 360 / segments.length;
  return (
    <div className="relative w-[min(86vw,360px)] aspect-square">
      <div
        className="absolute inset-0 rounded-full shadow-[0_20px_50px_rgb(0_0_0/0.16)]"
        style={{
          transform: `rotate(${rotation}deg)`,
          transition: `transform ${durationMs}ms cubic-bezier(0.15, 0.85, 0.25, 1)`,
        }}
      >
        <svg viewBox="-102 -102 204 204" className="w-full h-full" aria-hidden="true">
          {segments.map((segment, i) => {
            const from = i * slice;
            const isLanded = landed === i;
            return (
              <g key={segment.radioId}>
                <path
                  d={slicePath(from, from + slice)}
                  fill={isLanded ? "#b5ff47" : i % 2 === 0 ? "#1e1e26" : "#17171d"}
                  stroke="#111116"
                  strokeWidth={1.2}
                  style={{ transition: "fill 300ms" }}
                />
                <text
                  transform={`rotate(${from + slice / 2 - 90}) translate(88 0)`}
                  textAnchor="end"
                  dominantBaseline="central"
                  fontSize={9}
                  fontWeight={600}
                  fill={isLanded ? "#0a0a0d" : "#f4f4f8"}
                >
                  {segment.label}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      <svg
        viewBox="0 0 20 18"
        className="absolute left-1/2 -top-2.5 -translate-x-1/2 w-6 drop-shadow-[0_2px_3px_rgb(0_0_0/0.25)]"
        aria-hidden="true"
      >
        <path d="M0 0 H20 L10 18 Z" fill="#b5ff47" />
      </svg>

      <button
        type="button"
        onClick={onSpin}
        disabled={spinning}
        aria-label="Lancer la roue"
        className="m-press absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[27%] aspect-square rounded-full bg-[var(--m-accent)] text-[var(--m-on-accent)] border-[5px] border-[var(--m-bg)] text-[15px] font-bold"
      >
        {spinning ? <Loader2 size={22} className="m-spin mx-auto" /> : "Lancer"}
      </button>
    </div>
  );
};

export const MobileSpin = () => {
  const { navigate } = useMobile();
  const { state } = usePlayer();
  const wheel = useSpin();
  const { run: add, pending } = useMutation(addTracks);
  const [addedId, setAddedId] = useState<number | null>(null);

  const label = wheel.landed !== null ? wheel.segments[wheel.landed]?.label : null;
  // Adding to an idle player starts it, so the button says what will actually happen.
  const idle = !state?.current && (state?.queue.length ?? 0) === 0;

  const handleAdd = async (track: Track) => {
    const result = await add({ tracks: [track], mode: "append" });
    if (result.ok) setAddedId(track.trackId);
  };

  return (
    <div>
      <ScreenHeader title="La roue" subtitle="Un titre au hasard d'une radio Deezer" />

      <div className="flex justify-center px-5 pt-2">
        <LightWheel
          segments={wheel.segments}
          rotation={wheel.rotation}
          durationMs={wheel.durationMs}
          landed={wheel.landed}
          spinning={wheel.spinning}
          onSpin={wheel.spin}
        />
      </div>

      <div className="px-5 mt-8 min-h-[190px]" aria-live="polite">
        {wheel.landed === null && !wheel.spinning && (
          <p className="text-center text-[15px] text-[var(--m-ink-2)]">
            Lance la roue et écoute ce qu'elle choisit.
          </p>
        )}

        {wheel.spinning && label && (
          <p className="flex items-center justify-center gap-2 text-[15px] text-[var(--m-ink-2)]">
            <Loader2 size={15} className="m-spin" /> Un titre de {label}…
          </p>
        )}

        {wheel.failed && label && (
          <p className="text-center text-[15px] text-[var(--m-ink-2)]">
            Rien n'est sorti de {label}. Relance la roue.
          </p>
        )}

        {wheel.track && label && (
          <div key={wheel.track.trackId} className="m-fade-in">
            <div className="flex items-center gap-4 p-3 rounded-[22px] bg-[var(--m-surface)] shadow-[0_1px_0_var(--m-line)]">
              <Art
                src={wheel.track.artwork}
                alt={wheel.track.album || wheel.track.title}
                className="w-[72px] h-[72px] rounded-[14px] shrink-0"
              />
              <div className="flex-1 min-w-0">
                <p className="text-[12px] font-semibold uppercase tracking-[0.06em] text-[var(--m-accent)]">
                  {label}
                </p>
                <p className="text-[17px] font-semibold truncate mt-0.5">{wheel.track.title}</p>
                <button
                  type="button"
                  onClick={() => wheel.track && navigate(mobileHref.artist(wheel.track.artist))}
                  className="block max-w-full text-left text-[14px] text-[var(--m-ink-2)] truncate"
                >
                  {wheel.track.artist} · {fmtTime(wheel.track.durationMs)}
                </button>
              </div>
            </div>

            <div className="flex gap-2.5 mt-3">
              <button
                type="button"
                onClick={() => wheel.track && handleAdd(wheel.track)}
                disabled={pending || addedId === wheel.track.trackId}
                className={cn(
                  "m-press flex-1 h-12 rounded-full text-[16px] font-semibold flex items-center justify-center gap-2",
                  addedId === wheel.track.trackId
                    ? "bg-[var(--m-fill)] text-[var(--m-ink)]"
                    : "bg-[var(--m-accent)] text-[var(--m-on-accent)]"
                )}
              >
                {pending ? (
                  <Loader2 size={17} className="m-spin" />
                ) : addedId === wheel.track.trackId ? (
                  <Check size={17} />
                ) : idle ? (
                  <Play size={16} fill="currentColor" strokeWidth={0} />
                ) : (
                  <Plus size={18} />
                )}
                {addedId === wheel.track.trackId
                  ? "Ajouté"
                  : idle
                    ? "Écouter"
                    : "Ajouter à la file"}
              </button>
              <button
                type="button"
                onClick={wheel.reroll}
                className="m-press h-12 px-5 rounded-full bg-[var(--m-fill)] text-[var(--m-ink)] text-[16px] font-semibold flex items-center gap-2"
              >
                <Shuffle size={16} /> Un autre
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
