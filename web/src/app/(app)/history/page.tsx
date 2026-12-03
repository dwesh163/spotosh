import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { ErrorCard } from "@/components/error";
import { HistoryList } from "@/components/history/list";
import { Button } from "@/components/ui/button";
import { load } from "@/lib/load";
import { playback } from "@/services/playback";

export default async function HistoryPage() {
  const { data: history, error } = await load(playback.history(), []);

  return (
    <div className="h-full flex flex-col overflow-hidden">
      <div className="flex items-center gap-3 px-6 py-[18px] border-b border-outline shrink-0">
        <Button variant="icon" size="icon-sm" asChild>
          <Link href="/" aria-label="Back">
            <ArrowLeft size={17} />
          </Link>
        </Button>
        <div>
          <p className="text-[15px] font-bold">History</p>
          <p className="text-[11px] text-muted mt-0.5">
            {history.length} track{history.length !== 1 ? "s" : ""}
          </p>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto">
        <div className="px-6 py-4">
          {error ? <ErrorCard error={error} /> : <HistoryList initialHistory={history} />}
        </div>
      </div>
    </div>
  );
}
