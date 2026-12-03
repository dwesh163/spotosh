"use client";

import { useCallback, useState } from "react";
import { toast } from "sonner";
import { messageFor } from "@/constants/messages";
import type { ActionResult } from "@/lib/action";

/**
 * Runs a server action and tells the user when it fails. A client component never awaits an
 * action and ignores the outcome: that is how "I clicked and nothing happened" goes unnoticed.
 */
export function useMutation<Args extends unknown[], Data>(
  action: (...args: Args) => Promise<ActionResult<Data>>
) {
  const [pending, setPending] = useState(false);

  const run = useCallback(
    async (...args: Args): Promise<ActionResult<Data>> => {
      setPending(true);
      try {
        const result = await action(...args);
        if (!result.ok) toast.error(messageFor(result.code, result.message));
        return result;
      } catch {
        // The request itself failed (offline, server restarting), not the action.
        toast.error(messageFor("internal"));
        return { ok: false, code: "internal", message: "" };
      } finally {
        setPending(false);
      }
    },
    [action]
  );

  return { run, pending };
}
