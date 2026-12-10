import { DisplayScreen } from "./display-screen";

/** `/display?lite=1` is the version for the host's kiosk, where effects cost CPU. */
export default async function DisplayPage({
  searchParams,
}: {
  searchParams: Promise<{ lite?: string }>;
}) {
  const { lite } = await searchParams;
  return <DisplayScreen lite={lite === "1"} />;
}
