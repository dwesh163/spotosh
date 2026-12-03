import { ArrowLeft, Music2 } from "lucide-react";
import Link from "next/link";
import { ErrorCard } from "@/components/error";
import { TrackList } from "@/components/track/list";
import { Button } from "@/components/ui/button";
import { load } from "@/lib/load";
import { safeDecode } from "@/lib/utils";
import { deezer } from "@/services/deezer";

type Props = { params: Promise<{ name: string }> };

export default async function ArtistPage({ params }: Props) {
  const artist = safeDecode((await params).name);
  const { data: tracks, error } = await load(deezer.artistTracks(artist), []);

  return (
    <div className="h-full flex flex-col overflow-hidden">
      <div className="flex items-center gap-3 px-6 py-[18px] border-b border-outline shrink-0">
        <Button variant="icon" size="icon-sm" asChild>
          <Link href="/" aria-label="Back">
            <ArrowLeft size={17} />
          </Link>
        </Button>
        <div className="flex-1 min-w-0">
          <p className="text-[15px] font-bold overflow-hidden whitespace-nowrap text-ellipsis">
            {artist}
          </p>
          <p className="text-[11px] text-muted mt-0.5">Artist · {tracks.length} top tracks</p>
        </div>
        <Music2 size={18} className="text-muted" />
      </div>

      <div className="flex-1 overflow-y-auto">
        <div className="px-6 py-4">
          {error ? <ErrorCard error={error} /> : <TrackList tracks={tracks} />}
        </div>
      </div>
    </div>
  );
}
