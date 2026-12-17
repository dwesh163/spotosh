import { RowSkeleton } from "@/mobile/ui/track-row";

/** While an artist, album or the history loads from the server. */
export default function MobileLoading() {
  return (
    <output aria-busy="true" aria-label="Chargement" className="block">
      <div className="px-5 pt-3 pb-5">
        <div className="m-skeleton w-10 h-10 rounded-full" />
        <div className="m-skeleton mt-4 h-9 w-3/5 rounded-lg" />
        <div className="m-skeleton mt-2.5 h-4 w-2/5 rounded-md" />
      </div>
      <RowSkeleton count={8} />
    </output>
  );
}
