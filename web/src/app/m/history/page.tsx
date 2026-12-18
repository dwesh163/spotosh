import { load } from "@/lib/load";
import { MobileHistory } from "@/mobile/screens/history";
import { playback } from "@/services/playback";

export default async function MobileHistoryPage() {
  const { data: history, error } = await load(playback.history(), []);
  return <MobileHistory initialHistory={history} error={error} />;
}
