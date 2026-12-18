"use client";

import { AlertTriangle, X } from "lucide-react";
import { messageFor } from "@/constants/messages";
import { cn } from "@/lib/utils";
import type { PlayerError } from "@/types/music";

/** A section that failed to load, while the rest of the screen still works. */
export const LoadError = ({ error }: { error: string }) => (
  <div
    role="alert"
    className="mx-5 flex items-center gap-3 rounded-[18px] bg-[var(--m-red-bg)] px-4 py-3.5 text-[14px] text-[var(--m-red)]"
  >
    <AlertTriangle size={17} className="shrink-0" />
    <span>{messageFor(error)}</span>
  </div>
);

/** Why the player stopped, until someone dismisses it. */
export const PlayerErrorCard = ({
  error,
  onDismiss,
  dark = false,
}: {
  error: PlayerError;
  onDismiss: () => void;
  dark?: boolean;
}) => (
  <div
    role="alert"
    className={cn(
      "flex items-start gap-3 rounded-[18px] px-4 py-3 text-[13px] leading-snug m-fade-in",
      dark ? "bg-[#3a1d1f] text-[#ffb4b4]" : "bg-[var(--m-red-bg)] text-[var(--m-red)]"
    )}
  >
    <AlertTriangle size={16} className="shrink-0 mt-0.5" />
    <p className="flex-1 min-w-0">
      {error.track && <strong className="font-semibold">{error.track} : </strong>}
      {error.message}
    </p>
    <button
      type="button"
      onClick={onDismiss}
      aria-label="Ignorer l'erreur"
      className="m-press -m-1 p-1 shrink-0 opacity-80"
    >
      <X size={16} />
    </button>
  </div>
);
