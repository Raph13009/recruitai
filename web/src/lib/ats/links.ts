import "server-only";
import { headers } from "next/headers";
import { linkState } from "@/lib/ats/stages";
import type { InterviewSession } from "@/lib/db/types";

/** Shown to a candidate whose link has expired or was cancelled: neither the job, nor the reason. */
export const CLOSED_LINK =
  "Ce lien d’entretien n’est plus valable. Merci de contacter l’agence qui vous l’a envoyé pour en recevoir un nouveau.";

type LinkFields = Pick<InterviewSession, "status" | "started_at" | "expires_at" | "revoked_at" | "attempts_used" | "max_attempts">;

/** The candidate can do nothing more with this link, although it still has a try. */
export function isClosedLink(link: LinkFields): boolean {
  const state = linkState(link);
  return state === "expired" || state === "revoked";
}

export async function interviewOrigin(): Promise<string> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const local = host.startsWith("localhost") || host.startsWith("127.");
  return `${h.get("x-forwarded-proto") ?? (local ? "http" : "https")}://${host}`;
}

export const interviewUrl = (origin: string, token: string) => `${origin}/interview/${token}`;
