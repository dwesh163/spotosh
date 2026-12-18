"use client";

import {
  ChevronRight,
  Clock,
  Dices,
  Download,
  LogOut,
  Monitor,
  Share,
  UserRound,
} from "lucide-react";
import { useEffect, useState } from "react";
import { signOutAction } from "@/actions/auth";
import { cn } from "@/lib/utils";
import { useMobile } from "@/mobile/context";
import { mobileHref } from "@/mobile/lib/links";
import { Art } from "@/mobile/ui/art";
import { BottomSheet } from "@/mobile/ui/bottom-sheet";

type InstallPrompt = Event & { prompt: () => Promise<void> };

/** How this page was opened: from the home screen, or in the browser (and which one). */
function useInstallState() {
  const [standalone, setStandalone] = useState(true);
  const [ios, setIos] = useState(false);
  const [prompt, setPrompt] = useState<InstallPrompt | null>(null);

  useEffect(() => {
    setStandalone(
      window.matchMedia("(display-mode: standalone)").matches ||
        (navigator as Navigator & { standalone?: boolean }).standalone === true
    );
    setIos(/iPhone|iPad|iPod/i.test(navigator.userAgent));
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setPrompt(e as InstallPrompt);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, []);

  return { standalone, ios, prompt, clearPrompt: () => setPrompt(null) };
}

const Switch = ({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  label: string;
}) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={label}
    onClick={() => onChange(!checked)}
    className={cn(
      "relative w-[51px] h-[31px] rounded-full shrink-0 transition-colors duration-200",
      checked ? "bg-[var(--m-accent)]" : "bg-[var(--m-fill-2)]"
    )}
  >
    <span
      className="absolute top-[2px] left-[2px] w-[27px] h-[27px] rounded-full bg-white shadow-[0_2px_6px_rgb(0_0_0/0.2)] transition-transform duration-200"
      style={{ transform: checked ? "translateX(20px)" : "none" }}
    />
  </button>
);

const Row = ({
  icon,
  label,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
}) => (
  <button
    type="button"
    onClick={onClick}
    className="m-press w-full flex items-center gap-3.5 px-5 h-[54px] text-left text-[16px] text-[var(--m-ink)]"
  >
    <span className="w-8 h-8 rounded-[9px] bg-[var(--m-fill)] flex items-center justify-center text-[var(--m-ink)]">
      {icon}
    </span>
    <span className="flex-1">{label}</span>
    <ChevronRight size={18} className="text-[var(--m-ink-3)]" />
  </button>
);

type SettingsProps = {
  open: boolean;
  onClose: () => void;
  lockScreen: boolean;
  onLockScreen: (value: boolean) => void;
};

export const SettingsSheet = ({ open, onClose, lockScreen, onLockScreen }: SettingsProps) => {
  const { user, navigate } = useMobile();
  const install = useInstallState();

  const go = (href: string) => {
    onClose();
    navigate(href);
  };

  return (
    <BottomSheet open={open} onClose={onClose} label="Réglages">
      <div className="pb-4">
        <div className="flex items-center gap-3.5 px-5 pt-1 pb-4">
          {user.image ? (
            <Art src={user.image} alt={user.name ?? "Toi"} className="w-12 h-12 rounded-full" />
          ) : (
            <span className="w-12 h-12 rounded-full bg-[var(--m-fill)] flex items-center justify-center">
              <UserRound size={22} />
            </span>
          )}
          <div className="min-w-0">
            <p className="text-[18px] font-semibold truncate">{user.name ?? "Connecté"}</p>
            <p className="text-[13px] text-[var(--m-ink-2)]">Connecté avec GitHub</p>
          </div>
        </div>

        {!install.standalone && (
          <div className="mx-4 mb-3 rounded-[20px] bg-[var(--m-bg)] p-4">
            <p className="text-[15px] font-semibold flex items-center gap-2">
              <Download size={17} /> Installer Spotosh
            </p>
            {install.prompt ? (
              <button
                type="button"
                onClick={async () => {
                  await install.prompt?.prompt();
                  install.clearPrompt();
                }}
                className="m-press mt-3 w-full h-11 rounded-full bg-[var(--m-accent)] text-[var(--m-on-accent)] text-[15px] font-bold"
              >
                Ajouter à l'écran d'accueil
              </button>
            ) : (
              <p className="mt-1.5 text-[14px] leading-snug text-[var(--m-ink-2)]">
                {install.ios ? (
                  <>
                    Dans Safari, touche <Share size={14} className="inline -mt-1" /> Partager puis «
                    Sur l'écran d'accueil ».
                  </>
                ) : (
                  "Dans le menu du navigateur, choisis « Ajouter à l'écran d'accueil »."
                )}
              </p>
            )}
          </div>
        )}

        <div className="mx-4 rounded-[20px] bg-[var(--m-bg)] px-4 py-3.5 flex items-start gap-3">
          <div className="flex-1">
            <p className="text-[15px] font-semibold">Widget sur l'écran verrouillé</p>
            <p className="mt-1 text-[13px] leading-snug text-[var(--m-ink-2)]">
              Titre, pochette et commandes sur l'écran verrouillé. Le téléphone joue un son
              silencieux pendant la lecture : une autre app de musique sur ce téléphone se met en
              pause.
            </p>
          </div>
          <Switch
            checked={lockScreen}
            onChange={onLockScreen}
            label="Widget sur l'écran verrouillé"
          />
        </div>

        <div className="mt-3">
          <Row
            icon={<Clock size={17} />}
            label="Historique"
            onClick={() => go(mobileHref.history)}
          />
          <Row icon={<Dices size={17} />} label="La roue" onClick={() => go(mobileHref.spin)} />
          <a
            href={mobileHref.desktop}
            className="m-press w-full flex items-center gap-3.5 px-5 h-[54px] text-[16px] text-[var(--m-ink)] no-underline"
          >
            <span className="w-8 h-8 rounded-[9px] bg-[var(--m-fill)] flex items-center justify-center">
              <Monitor size={17} />
            </span>
            <span className="flex-1">Version ordinateur</span>
            <ChevronRight size={18} className="text-[var(--m-ink-3)]" />
          </a>
        </div>

        <form action={signOutAction} className="px-4 mt-2">
          <button
            type="submit"
            className="m-press w-full h-12 rounded-full bg-[var(--m-red-bg)] text-[var(--m-red)] text-[16px] font-semibold flex items-center justify-center gap-2"
          >
            <LogOut size={17} /> Se déconnecter
          </button>
        </form>
      </div>
    </BottomSheet>
  );
};
