import { load } from "@/lib/load";
import { safeDecode } from "@/lib/utils";
import { TrackScreen } from "@/mobile/screens/tracks";
import { deezer } from "@/services/deezer";

type Props = { params: Promise<{ name: string }> };

export default async function MobileArtistPage({ params }: Props) {
  const artist = safeDecode((await params).name);
  const { data: tracks, error } = await load(deezer.artistTracks(artist), []);
  return (
    <TrackScreen
      kind="artist"
      title={artist}
      subtitle={`Artiste · ${tracks.length} titres populaires`}
      tracks={tracks}
      error={error}
    />
  );
}
