"use client";

import { createContext, useContext } from "react";

export type MobileUser = { name: string | null; image: string | null };

type MobileContextValue = {
  user: MobileUser;
  openPlayer: () => void;
  closePlayer: () => void;
  openSettings: () => void;
  /** Back to the previous mobile screen, or home when the app was opened on this one. */
  goBack: () => void;
  /** Close the player if needed, then navigate. */
  navigate: (href: string) => void;
};

export const MobileContext = createContext<MobileContextValue>({
  user: { name: null, image: null },
  openPlayer: () => {},
  closePlayer: () => {},
  openSettings: () => {},
  goBack: () => {},
  navigate: () => {},
});

export const useMobile = () => useContext(MobileContext);
