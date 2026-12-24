"use client";

import { useCallback, useTransition } from "react";
import { toast } from "sonner";
import type { ActionResult } from "@/lib/ats/views";

/** A lost connection becomes an ordinary refusal. */
export async function settle(action: Promise<ActionResult>): Promise<ActionResult> {
  try {
    return await action;
  } catch {
    return { ok: false, error: "Le serveur n’a pas répondu. Vérifiez votre connexion, puis réessayez." };
  }
}

export const reportError = (result: ActionResult) =>
  toast.error(result.error ?? "L’action n’a pas pu être faite. Réessayez.");

/** For a failure that the recruiter could miss: the message waits to be closed. */
export const STAYS = { duration: Infinity, closeButton: true };

/** Runs an action from a button: `done` after a success, a message after a refusal. */
export function useAction() {
  const [pending, startTransition] = useTransition();
  const run = useCallback((action: () => Promise<ActionResult>, done?: () => void) => {
    startTransition(async () => {
      const result = await settle(action());
      if (result.ok) done?.();
      else reportError(result);
    });
  }, []);
  return [run, pending] as const;
}
