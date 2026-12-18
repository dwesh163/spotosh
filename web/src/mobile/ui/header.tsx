"use client";

import { ArrowLeft } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { useMobile } from "@/mobile/context";

type CircleButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & { label: string };

/** The round buttons of the top bar. */
export const CircleButton = ({ label, className, children, ...props }: CircleButtonProps) => (
  <button
    type="button"
    aria-label={label}
    title={label}
    className={cn(
      "m-press w-10 h-10 rounded-full bg-[var(--m-fill)] text-[var(--m-ink)] flex items-center justify-center shrink-0",
      className
    )}
    {...props}
  >
    {children}
  </button>
);

type ScreenHeaderProps = {
  title: string;
  subtitle?: ReactNode;
  /** Home has no back button. */
  back?: boolean;
  /** Top-left, where the back button would be (the logo on home). */
  leading?: ReactNode;
  actions?: ReactNode;
  /** Between the top bar and the title (an album cover). */
  hero?: ReactNode;
};

/** Big title, like the reference: a quiet top bar, then the title in large bold type. */
export const ScreenHeader = ({
  title,
  subtitle,
  back = true,
  leading,
  actions,
  hero,
}: ScreenHeaderProps) => {
  const { goBack } = useMobile();
  return (
    <header className="px-5 pt-3 pb-5">
      <div className="flex items-center gap-2 h-11">
        {back && (
          <CircleButton label="Retour" onClick={goBack}>
            <ArrowLeft size={19} strokeWidth={2.2} />
          </CircleButton>
        )}
        {leading}
        <div className="ml-auto flex items-center gap-2">{actions}</div>
      </div>
      {hero && <div className="mt-2 flex justify-center">{hero}</div>}
      <h1 className="mt-4 text-[34px] leading-[1.05] font-extrabold tracking-[-0.02em] text-[var(--m-ink)] break-words">
        {title}
      </h1>
      {subtitle && (
        <div className="mt-1.5 text-[15px] text-[var(--m-ink-2)] flex items-center gap-1.5 flex-wrap">
          {subtitle}
        </div>
      )}
    </header>
  );
};

/** "• 3 à l'écoute": the accent dot, for live counts. */
export const LiveDot = ({ children }: { children: ReactNode }) => (
  <span className="inline-flex items-center gap-1.5">
    <span className="w-[7px] h-[7px] rounded-full bg-[var(--m-accent)]" aria-hidden />
    {children}
  </span>
);
