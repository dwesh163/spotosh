"use client";

import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="h-full flex flex-col items-center justify-center gap-4 p-8 text-center text-muted">
      <AlertTriangle size={38} strokeWidth={1} />
      <div>
        <p className="text-sm text-foreground">Something went wrong</p>
        {error.digest && <p className="mt-1 font-mono text-[11px]">ref {error.digest}</p>}
      </div>
      <Button onClick={reset} size="sm">
        Try again
      </Button>
    </div>
  );
}
