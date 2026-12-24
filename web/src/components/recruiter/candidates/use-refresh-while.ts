"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

const MINUTE = 60_000;

/** Every 5 s at first, then less often. The server itself declares a computation dead after 6 minutes. */
export const refreshDelay = (elapsed: number) => (elapsed < 2 * MINUTE ? 5_000 : elapsed < 8 * MINUTE ? 15_000 : MINUTE);

/**
 * Reloads the data of the page while something is being computed on the server. `pending`: what is being computed.
 * Something new starts the fast pace again.
 */
export function useRefreshWhile(pending: string[]) {
  const router = useRouter();
  const key = [...pending].sort().join();
  useEffect(() => {
    if (!key) return;
    const start = Date.now();
    let timer: number;
    const plan = () => {
      timer = window.setTimeout(() => {
        if (document.visibilityState === "visible") router.refresh();
        plan();
      }, refreshDelay(Date.now() - start));
    };
    plan();
    return () => window.clearTimeout(timer);
  }, [key, router]);
}

export function RefreshWhile({ pending }: { pending: string[] }) {
  useRefreshWhile(pending);
  return null;
}
