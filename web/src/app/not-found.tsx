import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="h-full flex flex-col items-center justify-center gap-4 p-8 text-center text-muted">
      <p className="text-sm">This page does not exist.</p>
      <Button asChild size="sm">
        <Link href="/">Back to the player</Link>
      </Button>
    </div>
  );
}
