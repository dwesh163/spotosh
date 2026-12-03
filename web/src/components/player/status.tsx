"use client";

import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Connection } from "@/providers/player";
import type { PlayerState } from "@/types/music";

type StatusLineProps = {
  state: PlayerState | null;
  connection: Connection;
  onDismissError: () => void;
};

/** Says out loud why nothing is happening, instead of leaving a silent player. */
export const StatusLine = ({ state, connection, onDismissError }: StatusLineProps) => {
  const error = state?.status === "idle" ? state.error : null;

  let text: string;
  let tone: "ok" | "warn" = "ok";
  if (connection !== "live" || !state) {
    text = connection === "connecting" ? "connecting…" : "reconnecting…";
    tone = "warn";
  } else if (!state.engineConnected) {
    text = "audio engine offline, restarting…";
    tone = "warn";
  } else if (state.buffering) {
    text = "buffering…";
  } else {
    text = `${state.listeners} listening`;
  }

  return (
    <div className="min-h-4 flex flex-col gap-2 text-center">
      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-[#ff6b6b]/30 bg-[#ff6b6b]/10 px-3 py-2 text-left text-[11px] leading-snug text-[#ff9a9a]"
        >
          <span className="flex-1">
            {error.track && <strong className="font-bold">{error.track}: </strong>}
            {error.message}
          </span>
          <button
            type="button"
            onClick={onDismissError}
            aria-label="Dismiss"
            className="shrink-0 cursor-pointer border-none bg-transparent text-inherit opacity-70 hover:opacity-100"
          >
            <X size={12} />
          </button>
        </div>
      )}
      <p
        className={cn(
          "text-[10px] font-mono",
          tone === "warn" ? "text-[#ffb347]" : "text-muted opacity-50"
        )}
      >
        {text}
      </p>
    </div>
  );
};
