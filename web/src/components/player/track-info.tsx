"use client";

import Link from "next/link";
import { Fragment } from "react";
import { Avatar } from "@/components/ui/avatar";
import type { QueueItem } from "@/types/music";

type TrackInfoProps = {
  current: QueueItem | null;
};

export const TrackInfo = ({ current }: TrackInfoProps) => {
  if (!current)
    return (
      <div className="min-h-12">
        <div className="h-[18px] w-[65%] bg-muted-2 rounded-[5px] mb-2" />
        <div className="h-[13px] w-[42%] bg-muted-2 rounded-[5px]" />
      </div>
    );

  return (
    <div className="min-h-12 animate-fade-up">
      <p className="text-[19px] font-extrabold mb-1 leading-[1.2] overflow-hidden whitespace-nowrap text-ellipsis">
        {current.title}
      </p>
      <p className="text-[13px] text-muted overflow-hidden whitespace-nowrap text-ellipsis">
        <Link
          href={`/artist/${encodeURIComponent(current.artist)}`}
          className="text-inherit no-underline hover:opacity-70 transition-opacity"
        >
          {current.artist}
        </Link>
        {current.album && (
          <Fragment>
            <span className="opacity-50"> · </span>
            <Link
              href={`/album/${encodeURIComponent(current.album)}/${encodeURIComponent(current.artist)}`}
              className="text-inherit no-underline opacity-65 hover:opacity-45 transition-opacity"
            >
              {current.album}
            </Link>
          </Fragment>
        )}
      </p>
      {current.addedBy && (
        <p className="flex items-center gap-1.5 text-[11px] text-muted mt-1.5 min-w-0">
          <Avatar adder={current.addedBy} className="w-4 h-4 text-[9px]" />
          <span className="overflow-hidden whitespace-nowrap text-ellipsis">
            Added by <span className="text-foreground font-semibold">{current.addedBy.name}</span>
          </span>
        </p>
      )}
    </div>
  );
};
