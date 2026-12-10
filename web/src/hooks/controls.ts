"use client";

import { useCallback } from "react";
import { type ControlInput, control } from "@/actions/player";
import { useMutation } from "@/hooks/mutation";

/** `displayKey`: the kiosk's key, for /display without a session. */
export const useControls = (displayKey?: string) => {
  const { run } = useMutation(control);
  const send = useCallback((input: ControlInput) => run(input, displayKey), [run, displayKey]);
  return { send };
};
