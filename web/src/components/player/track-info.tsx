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
      <div className="flex items-center gap-2 mb-1">
        <p className="flex-1 min-w-0 text-[19px] font-extrabold leading-[1.2] overflow-hidden whitespace-nowrap text-ellipsis">
          {current.title}
        </p>
        {current.addedBy && (
          <span title={`Added by ${current.addedBy.name}`} className="flex shrink-0">
            <Avatar adder={current.addedBy} className="w-7 h-7 text-[12px]" />
            <span className="sr-only">Added by {current.addedBy.name}</span>
          </span>
        )}
      </div>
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
    </div>
  );
};
