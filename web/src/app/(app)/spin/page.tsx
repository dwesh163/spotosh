import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { SpinPanel } from "@/components/wheel/spin-panel";

export default function SpinPage() {
  return (
    <div className="h-full flex flex-col overflow-hidden">
      <div className="flex items-center gap-3 px-6 py-[18px] border-b border-outline shrink-0">
        <Button variant="icon" size="icon-sm" asChild>
          <Link href="/" aria-label="Back">
            <ArrowLeft size={17} />
          </Link>
        </Button>
        <div>
          <p className="text-[15px] font-bold">Spin</p>
          <p className="text-[11px] text-muted mt-0.5">A random track from a Deezer radio</p>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto">
        <SpinPanel />
      </div>
    </div>
  );
}
