"use client";

import { ArrowRight, X } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Art } from "@/mobile/ui/art";

type SectionProps = {
  icon?: ReactNode;
  title: string;
  /** Grey words after the title, like "shared folder" in the reference. */
  note?: string;
  /** Right side: a count with an arrow, or any control. */
  trailing?: ReactNode;
  onMore?: () => void;
  children: ReactNode;
  className?: string;
};

export const Section = ({
  icon,
  title,
  note,
  trailing,
  onMore,
  children,
  className,
}: SectionProps) => (
  <section className={cn("mt-7", className)}>
    <div className="flex items-center gap-2.5 px-5 mb-3 min-h-8">
      {icon && (
        <span className="w-7 h-7 rounded-[8px] bg-[var(--m-fill)] text-[var(--m-accent)] flex items-center justify-center shrink-0">
          {icon}
        </span>
      )}
      <h2 className="text-[16px] font-semibold text-[var(--m-ink)] truncate">
        {title}
        {note && <span className="font-normal text-[var(--m-ink-2)]"> {note}</span>}
      </h2>
      <div className="ml-auto flex items-center shrink-0">
        {trailing}
        {onMore && (
          <button
            type="button"
            onClick={onMore}
            aria-label={`Tout voir : ${title}`}
            className="m-press h-8 pl-2 -mr-1 flex items-center gap-1 text-[15px] font-semibold text-[var(--m-ink)]"
          >
            <ArrowRight size={18} strokeWidth={2.2} />
          </button>
        )}
      </div>
    </div>
    {children}
  </section>
);

type CoverCardProps = {
  artwork: string;
  title: string;
  subtitle: string;
  size?: number;
  /** Button in the bottom-right corner of the cover (the reference's round play button). */
  action?: ReactNode;
  /** Small "×" in the top-right corner. */
  onDismiss?: () => void;
  dismissLabel?: string;
  badge?: ReactNode;
  onOpen?: () => void;
};

export const CoverCard = ({
  artwork,
  title,
  subtitle,
  size = 150,
  action,
  onDismiss,
  dismissLabel = "Retirer",
  badge,
  onOpen,
}: CoverCardProps) => {
  const body = (
    <>
      <div
        className="relative rounded-[18px] overflow-hidden"
        style={{ width: size, height: size }}
      >
        <Art src={artwork} alt={title} className="w-full h-full" iconSize={28} />
        {badge && (
          <span className="absolute top-2 left-2 min-w-6 h-6 px-1.5 rounded-full bg-black/45 backdrop-blur-md text-white text-[12px] font-semibold flex items-center justify-center">
            {badge}
          </span>
        )}
      </div>
      <p className="mt-2 text-[15px] font-semibold leading-tight truncate text-[var(--m-ink)]">
        {title}
      </p>
      <p className="mt-0.5 text-[13px] text-[var(--m-ink-2)] truncate">{subtitle}</p>
    </>
  );

  return (
    <div className="relative" style={{ width: size }}>
      {onOpen ? (
        <button type="button" onClick={onOpen} className="m-press block w-full text-left">
          {body}
        </button>
      ) : (
        body
      )}
      {action && (
        <div className="absolute right-2" style={{ top: size - 44 }}>
          {action}
        </div>
      )}
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label={dismissLabel}
          className="m-press absolute top-2 right-2 w-7 h-7 rounded-full bg-black/40 backdrop-blur-md text-white flex items-center justify-center"
        >
          <X size={14} strokeWidth={2.4} />
        </button>
      )}
    </div>
  );
};

export const RailSkeleton = ({ size = 150 }: { size?: number }) => (
  <div className="m-rail" aria-hidden>
    {Array.from({ length: 4 }, (_, i) => (
      // biome-ignore lint/suspicious/noArrayIndexKey: identical placeholders, never reordered
      <div key={i} style={{ width: size }}>
        <div className="m-skeleton rounded-[18px]" style={{ width: size, height: size }} />
        <div className="m-skeleton h-4 w-4/5 rounded-md mt-2.5" />
        <div className="m-skeleton h-3 w-1/2 rounded-md mt-1.5" />
      </div>
    ))}
  </div>
);
