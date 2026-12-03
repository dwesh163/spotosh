"use client";

import { Disc3 } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/utils";

type CoverProps = { src: string; alt: string; className?: string; iconSize?: number };

/**
 * A cover image that can never break the page. `next/image` throws when the source is empty or
 * its host is not whitelisted; a missing cover must only ever mean a placeholder.
 */
export const Cover = ({ src, alt, className, iconSize = 16 }: CoverProps) => {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  if (!src || failedSrc === src) {
    return (
      <div className={cn("flex items-center justify-center bg-card text-muted", className)}>
        <Disc3 size={iconSize} strokeWidth={1.5} />
      </div>
    );
  }

  return (
    // biome-ignore lint/performance/noImgElement: a plain <img> cannot throw on an unlisted host
    <img
      src={src}
      alt={alt}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setFailedSrc(src)}
      className={className}
    />
  );
};
