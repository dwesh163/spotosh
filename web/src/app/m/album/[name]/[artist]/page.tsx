import { load } from "@/lib/load";
import { safeDecode } from "@/lib/utils";
import { TrackScreen } from "@/mobile/screens/tracks";
import { deezer } from "@/services/deezer";

type Props = { params: Promise<{ name: string; artist: string }> };

export default async function MobileAlbumPage({ params }: Props) {
  const { name, artist: artistParam } = await params;
  const album = safeDecode(name);
  const artist = safeDecode(artistParam);
  const { data: tracks, error } = await load(deezer.albumTracks(album, artist), []);
  return (
    <TrackScreen
      kind="album"
      title={album}
      subtitle={`Album · ${artist}`}
      tracks={tracks}
      error={error}
    />
  );
}
