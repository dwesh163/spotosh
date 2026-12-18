"use client";

import { Check, Loader2, Plus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

type AddButtonProps = {
  label: string;
  /** Resolves to false when it did not work (the error is already shown). */
  onAdd: () => Promise<boolean>;
  /** `overlay` sits on a cover; `plain` in a row. */
  variant?: "plain" | "overlay";
  className?: string;
};

/** "+" that becomes a spinner, then a check: the user always sees what the tap did. */
export const AddButton = ({ label, onAdd, variant = "plain", className }: AddButtonProps) => {
  const [phase, setPhase] = useState<"idle" | "adding" | "added">("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const handle = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (phase !== "idle") return;
    setPhase("adding");
    const ok = await onAdd();
    setPhase(ok ? "added" : "idle");
    if (ok) timer.current = setTimeout(() => setPhase("idle"), 1600);
  };

  return (
    <button
      type="button"
      onClick={handle}
      aria-label={label}
      title={label}
      className={cn(
        "m-press rounded-full flex items-center justify-center shrink-0",
        variant === "overlay"
          ? "w-9 h-9 bg-black/45 text-white backdrop-blur-md"
          : "w-9 h-9 bg-[var(--m-fill)] text-[var(--m-ink)]",
        phase === "added" &&
          variant === "plain" &&
          "bg-[var(--m-accent)] text-[var(--m-on-accent)]",
        className
      )}
    >
      {phase === "adding" && <Loader2 size={16} className="m-spin" />}
      {phase === "added" && <Check size={17} strokeWidth={2.6} />}
      {phase === "idle" && <Plus size={18} strokeWidth={2.4} />}
    </button>
  );
};
