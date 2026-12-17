"use client";

import { Disc3 } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/utils";

type ArtProps = {
  src: string;
  alt: string;
  className?: string;
  iconSize?: number;
  /** Placeholder colours for the dark surfaces (player). */
  dark?: boolean;
};

/** A cover that never breaks the page: a missing or broken image is a placeholder. */
export const Art = ({ src, alt, className, iconSize = 18, dark = false }: ArtProps) => {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  if (!src || failedSrc === src) {
    return (
      <div
        className={cn(
          "flex items-center justify-center",
          dark
            ? "bg-[var(--m-dark-2)] text-[var(--m-on-dark-2)]"
            : "bg-[var(--m-fill)] text-[var(--m-ink-3)]",
          className
        )}
      >
        <Disc3 size={iconSize} strokeWidth={1.4} />
      </div>
    );
  }

  return (
    // biome-ignore lint/performance/noImgElement: covers come from any host; a plain <img> cannot throw
    <img
      src={src}
      alt={alt}
      loading="lazy"
      decoding="async"
      draggable={false}
      referrerPolicy="no-referrer"
      onError={() => setFailedSrc(src)}
      className={cn("object-cover", className)}
    />
  );
};
