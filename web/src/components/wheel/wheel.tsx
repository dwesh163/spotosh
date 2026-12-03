import { cn } from "@/lib/utils";
import type { WheelSegment } from "@/types/music";

const R = 100;
const LABEL_EDGE = 90;

/** A point on the circle, `deg` measured clockwise from the top. */
const point = (deg: number, radius: number) => {
  const rad = (deg * Math.PI) / 180;
  return `${(Math.sin(rad) * radius).toFixed(3)} ${(-Math.cos(rad) * radius).toFixed(3)}`;
};

const slicePath = (from: number, to: number) =>
  `M0 0 L${point(from, R)} A${R} ${R} 0 0 1 ${point(to, R)} Z`;

type WheelProps = {
  segments: WheelSegment[];
  rotation: number;
  durationMs: number;
  landed: number | null;
  spinning: boolean;
  onSpin: () => void;
};

export const Wheel = ({ segments, rotation, durationMs, landed, spinning, onSpin }: WheelProps) => {
  const slice = 360 / segments.length;

  return (
    <div className="relative w-full max-w-[340px] aspect-square">
      <div
        className="absolute inset-0 rounded-full shadow-[0_24px_48px_rgba(0,0,0,0.6)]"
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
                  className={cn(
                    "stroke-bg transition-[fill] duration-300",
                    isLanded ? "fill-accent" : i % 2 === 0 ? "fill-card" : "fill-muted-3"
                  )}
                  strokeWidth={1.5}
                />
                <text
                  transform={`rotate(${from + slice / 2 - 90}) translate(${LABEL_EDGE} 0)`}
                  textAnchor="end"
                  dominantBaseline="central"
                  fontSize={9}
                  fontWeight={700}
                  className={isLanded ? "fill-black" : "fill-foreground"}
                >
                  {segment.label}
                </text>
              </g>
            );
          })}
          <circle r={R} fill="none" className="stroke-outline" strokeWidth={2} />
        </svg>
      </div>

      <svg
        viewBox="0 0 20 18"
        className="absolute left-1/2 -top-2 -translate-x-1/2 w-6 drop-shadow-[0_2px_4px_rgba(0,0,0,0.6)]"
        aria-hidden="true"
      >
        <path d="M0 0 H20 L10 18 Z" className="fill-accent" />
      </svg>

      <button
        type="button"
        onClick={onSpin}
        disabled={spinning}
        aria-label="Spin the wheel"
        className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[26%] aspect-square rounded-full bg-accent text-black border-4 border-bg font-display text-sm font-extrabold tracking-[0.14em] uppercase cursor-pointer transition-transform hover:scale-105 active:scale-95 disabled:cursor-not-allowed disabled:hover:scale-100"
      >
        Spin
      </button>
    </div>
  );
};
