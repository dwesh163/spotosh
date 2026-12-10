import { auth, isDisplayKey } from "@/lib/auth/server";
import { DisplayScreen } from "./display-screen";

/**
 * `/display?lite=1` is the version for the host's kiosk, where effects cost CPU. The controls show
 * for a signed-in user, or for the kiosk when its URL carries the right `key` (DISPLAY_KEY).
 */
export default async function DisplayPage({
  searchParams,
}: {
  searchParams: Promise<{ lite?: string; key?: string }>;
}) {
  const { lite, key } = await searchParams;
  const displayKey = isDisplayKey(key) ? key : undefined;
  const signedIn = !displayKey && !!(await auth())?.user;
  return (
    <DisplayScreen
      lite={lite === "1"}
      controls={!!displayKey || signedIn}
      displayKey={displayKey}
    />
  );
}
