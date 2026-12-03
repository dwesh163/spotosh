"use client";

import { useContext } from "react";
import { PlayerContext } from "@/providers/player";

/** Live player state; `state` is null until the first message arrives. */
export const usePlayer = () => useContext(PlayerContext);
