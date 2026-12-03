"use client";

import { useCallback } from "react";
import { type ControlInput, control } from "@/actions/player";
import { useMutation } from "@/hooks/mutation";

export const useControls = () => {
  const { run } = useMutation(control);
  const send = useCallback((input: ControlInput) => run(input), [run]);
  return { send };
};
