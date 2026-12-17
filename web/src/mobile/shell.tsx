"use client";

import { Hand } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MobileContext, type MobileUser } from "@/mobile/context";
import { animateSpring, project, VelocityTracker } from "@/mobile/lib/spring";
import { FullPlayer } from "@/mobile/player/full-player";
import { useLockScreenWidget } from "@/mobile/player/lock-screen";
import { MiniPlayer } from "@/mobile/player/mini-player";
import { useRemote } from "@/mobile/player/use-remote";
import { SettingsSheet } from "@/mobile/settings";

const LOCK_SCREEN_KEY = "spotosh-lockscreen";
/** Movement before a touch counts as a drag rather than a tap. */
const DRAG_SLOP = 8;

type Drag = {
  id: number;
  startX: number;
  startY: number;
  startP: number;
  dragging: boolean;
  tracker: VelocityTracker;
};

/** Past the ends the sheet follows less and less, instead of stopping dead. */
const rubberband = (over: number, constant = 0.55) =>
  (over * constant) / (1 + constant * Math.abs(over));

/**
 * The frame of the mobile app: the light page, the mini player on the dark base, the full
 * player under the page, the settings sheet and the lock-screen widget.
 */
export function MobileShell({ user, children }: { user: MobileUser; children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const remote = useRemote();

  const rootRef = useRef<HTMLDivElement>(null);
  const pageRef = useRef<HTMLDivElement>(null);
  const stripRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLElement>(null);
  const p = useRef(0);
  const travel = useRef(1);
  const anim = useRef<{ cancel: () => void } | null>(null);
  const drag = useRef<Drag | null>(null);
  const swallowClick = useRef(false);
  const [open, setOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [lockScreen, setLockScreen] = useState(true);

  // ── the player sheet ──────────────────────────────────────────────────────────────────────

  const setP = useCallback((value: number) => {
    p.current = value;
    rootRef.current?.style.setProperty("--p", value.toFixed(4));
  }, []);

  const measure = useCallback(() => {
    const page = pageRef.current;
    const strip = stripRef.current;
    if (!page || !strip) return;
    travel.current = Math.max(1, page.offsetHeight - strip.offsetHeight);
    rootRef.current?.style.setProperty("--travel", String(travel.current));
  }, []);

  useEffect(() => {
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [measure]);

  const animateTo = useCallback(
    (target: 0 | 1, velocity = 0) => {
      anim.current?.cancel();
      const root = rootRef.current;
      if (root) root.dataset.moving = "true";
      setOpen(target === 1);
      const run = animateSpring(p.current, target, setP, {
        response: 0.36,
        damping: velocity !== 0 ? 0.82 : 0.9,
        velocity,
      });
      anim.current = run;
      void run.done.then(() => {
        if (anim.current === run && root) root.dataset.moving = "false";
      });
    },
    [setP]
  );

  const openPlayer = useCallback(() => animateTo(1), [animateTo]);
  const closePlayer = useCallback(() => animateTo(0), [animateTo]);

  const onPointerDown = (e: React.PointerEvent<HTMLElement>) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest("[data-no-drag]")) return;
    measure();
    const tracker = new VelocityTracker();
    tracker.add(e.clientY);
    drag.current = {
      id: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startP: p.current,
      dragging: false,
      tracker,
    };
  };

  const onPointerMove = (e: React.PointerEvent<HTMLElement>) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    if (!d.dragging) {
      if (Math.abs(dx) > DRAG_SLOP && Math.abs(dx) > Math.abs(dy)) {
        drag.current = null; // a horizontal gesture is not ours
        return;
      }
      if (Math.abs(dy) < DRAG_SLOP) return;
      d.dragging = true;
      // Grabbing a sheet mid-flight takes it from where it is, at the finger's offset.
      anim.current?.cancel();
      d.startP = p.current;
      d.startY = e.clientY;
      e.currentTarget.setPointerCapture(e.pointerId);
      if (rootRef.current) rootRef.current.dataset.moving = "true";
    }
    d.tracker.add(e.clientY);
    const raw = d.startP - (e.clientY - d.startY) / travel.current;
    const value = raw > 1 ? 1 + rubberband(raw - 1) : raw < 0 ? rubberband(raw) : raw;
    setP(value);
  };

  const onPointerUp = (e: React.PointerEvent<HTMLElement>) => {
    const d = drag.current;
    drag.current = null;
    if (!d || d.id !== e.pointerId || !d.dragging) return;
    // The click a drag may end with comes right after pointerup; a drag that ends without one
    // must not leave the flag up for the next real tap.
    swallowClick.current = true;
    setTimeout(() => {
      swallowClick.current = false;
    }, 120);
    d.tracker.add(e.clientY);
    const v = d.tracker.velocity(); // px/s, down is positive
    // Decide on where the flick would land, not where the finger let go.
    const projected = p.current - project(v) / travel.current;
    animateTo(projected > 0.5 ? 1 : 0, -v / travel.current);
  };

  const onPointerCancel = () => {
    const d = drag.current;
    drag.current = null;
    if (d?.dragging) animateTo(p.current > 0.5 ? 1 : 0);
  };

  const dragHandlers = {
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onPointerCancel,
  };

  // A drag ends with a click on whatever was under the finger: that click is not a tap.
  const onClickCapture = (e: React.MouseEvent) => {
    if (!swallowClick.current) return;
    swallowClick.current = false;
    e.preventDefault();
    e.stopPropagation();
  };

  // ── navigation ───────────────────────────────────────────────────────────────────────────

  const visited = useRef<string[]>([]);
  const scrollMemory = useRef(new Map<string, number>());
  const lastPath = useRef<string | null>(null);

  useEffect(() => {
    const stack = visited.current;
    const isBack = stack.at(-2) === pathname;
    if (isBack) stack.pop();
    else if (stack.at(-1) !== pathname) stack.push(pathname);
    const el = scrollRef.current;
    if (el && lastPath.current !== pathname) {
      el.scrollTop = isBack ? (scrollMemory.current.get(pathname) ?? 0) : 0;
    }
    lastPath.current = pathname;
  }, [pathname]);

  const rememberScroll = useCallback(() => {
    if (scrollRef.current) scrollMemory.current.set(pathname, scrollRef.current.scrollTop);
  }, [pathname]);

  const navigate = useCallback(
    (href: string) => {
      if (p.current > 0) animateTo(0);
      rememberScroll();
      router.push(href);
    },
    [animateTo, router, rememberScroll]
  );

  const goBack = useCallback(() => {
    rememberScroll();
    if (visited.current.length > 1) router.back();
    else router.replace("/m");
  }, [router, rememberScroll]);

  // ── lock screen ──────────────────────────────────────────────────────────────────────────

  useEffect(() => {
    setLockScreen(localStorage.getItem(LOCK_SCREEN_KEY) !== "off");
  }, []);
  const changeLockScreen = useCallback((value: boolean) => {
    setLockScreen(value);
    localStorage.setItem(LOCK_SCREEN_KEY, value ? "on" : "off");
  }, []);
  useLockScreenWidget(remote, lockScreen);

  const context = useMemo(
    () => ({
      user,
      openPlayer,
      closePlayer,
      openSettings: () => setSettingsOpen(true),
      goBack,
      navigate,
    }),
    [user, openPlayer, closePlayer, goBack, navigate]
  );

  return (
    <MobileContext.Provider value={context}>
      <div
        ref={rootRef}
        className="m-app"
        data-open={open}
        data-moving="false"
        onClickCapture={onClickCapture}
      >
        <div className="m-full" inert={!open} {...dragHandlers}>
          <FullPlayer remote={remote} open={open} />
        </div>

        <div className="m-mini" inert={open} {...dragHandlers}>
          <MiniPlayer remote={remote} onOpen={openPlayer} />
        </div>

        <div ref={pageRef} className="m-page">
          <main ref={scrollRef} className="m-scroll" inert={open}>
            {children}
            <div className="h-10" />
          </main>
          <div className="m-page-veil" />
          <div ref={stripRef} className="m-strip" {...dragHandlers}>
            <button
              type="button"
              onClick={closePlayer}
              tabIndex={open ? 0 : -1}
              className="flex items-center gap-1.5 h-full px-6"
            >
              <Hand size={15} strokeWidth={1.8} />
              Glisser vers le bas pour masquer
            </button>
          </div>
        </div>

        <SettingsSheet
          open={settingsOpen}
          onClose={() => setSettingsOpen(false)}
          lockScreen={lockScreen}
          onLockScreen={changeLockScreen}
        />
      </div>
    </MobileContext.Provider>
  );
}
