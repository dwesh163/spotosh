"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { fmtTime } from "@/lib/utils";
import { mobileHref } from "@/mobile/lib/links";
import { Art } from "@/mobile/ui/art";
import type { Track } from "@/types/music";

type TrackRowProps = {
  track: Track;
  /** Under the title instead of "artist · album". */
  detail?: ReactNode;
  /** Buttons on the right. */
  trailing?: ReactNode;
  leading?: ReactNode;
};

export const TrackRow = ({ track, detail, trailing, leading }: TrackRowProps) => (
  <div className="flex items-center gap-3.5 px-5 py-2 min-h-[68px]">
    {leading}
    <Art
      src={track.artwork}
      alt={track.album || track.title}
      className="w-[52px] h-[52px] rounded-[12px] shrink-0"
    />
    <div className="flex-1 min-w-0">
      <p className="text-[16px] font-semibold leading-tight truncate text-[var(--m-ink)]">
        {track.title}
      </p>
      <p className="text-[13px] text-[var(--m-ink-2)] mt-1 truncate">
        {detail ?? (
          <>
            <Link href={mobileHref.artist(track.artist)} className="text-inherit no-underline">
              {track.artist}
            </Link>
            {track.album && (
              <>
                <span className="opacity-50"> · </span>
                <Link
                  href={mobileHref.album(track.album, track.artist)}
                  className="text-inherit no-underline"
                >
                  {track.album}
                </Link>
              </>
            )}
          </>
        )}
      </p>
    </div>
    <div className="flex items-center gap-2 shrink-0">
      {track.durationMs > 0 && (
        <span className="text-[12px] text-[var(--m-ink-3)] tabular-nums">
          {fmtTime(track.durationMs)}
        </span>
      )}
      {trailing}
    </div>
  </div>
);

export const RowSkeleton = ({ count = 6 }: { count?: number }) => (
  <div aria-hidden>
    {Array.from({ length: count }, (_, i) => (
      // biome-ignore lint/suspicious/noArrayIndexKey: identical placeholders, never reordered
      <div key={i} className="flex items-center gap-3.5 px-5 py-2 min-h-[68px]">
        <div className="m-skeleton w-[52px] h-[52px] rounded-[12px]" />
        <div className="flex-1">
          <div className="m-skeleton h-4 w-3/5 rounded-md" />
          <div className="m-skeleton h-3 w-2/5 rounded-md mt-2" />
        </div>
      </div>
    ))}
  </div>
);

export const EmptyState = ({
  icon,
  title,
  hint,
  action,
}: {
  icon: ReactNode;
  title: string;
  hint?: string;
  action?: ReactNode;
}) => (
  <div className="flex flex-col items-center text-center px-10 py-14 text-[var(--m-ink-2)] m-fade-in">
    <div className="w-16 h-16 rounded-full bg-[var(--m-fill)] flex items-center justify-center text-[var(--m-ink-2)]">
      {icon}
    </div>
    <p className="mt-4 text-[17px] font-semibold text-[var(--m-ink)]">{title}</p>
    {hint && <p className="mt-1 text-[14px] leading-snug">{hint}</p>}
    {action && <div className="mt-5">{action}</div>}
  </div>
);
