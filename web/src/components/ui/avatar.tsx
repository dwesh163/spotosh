"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import type { QueueItem } from "@/types/music";

type AvatarProps = { adder: NonNullable<QueueItem["addedBy"]>; className?: string };

/** Someone's profile picture, or their initial when there is none or it does not load. */
export const Avatar = ({ adder, className }: AvatarProps) => {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const base = cn("inline-block shrink-0 rounded-full object-cover align-middle", className);

  if (!adder.avatar || failedSrc === adder.avatar) {
    return (
      <span
        aria-hidden
        className={cn(
          base,
          "inline-flex items-center justify-center bg-muted-2 font-bold uppercase"
        )}
      >
        {adder.name.charAt(0)}
      </span>
    );
  }

  return (
    // biome-ignore lint/performance/noImgElement: a plain <img> cannot throw on an unlisted host
    <img
      src={adder.avatar}
      alt=""
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setFailedSrc(adder.avatar)}
      className={base}
    />
  );
};
