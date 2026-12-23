import "server-only";
import { env } from "@/lib/env";
import { getDemoJobBrief } from "@/lib/job";
import { isTavusQuotaError } from "@/lib/tavus/client";
import { defaultAgencyTavusFaceId } from "@/lib/tavus/faces-shared";
import { createTavusInterviewSession, stopTavusConversation } from "@/lib/tavus/session";

export type TavusQuotaStatus =
  | { configured: false; ok: false; reason: "not_configured" }
  | { configured: true; ok: true; reason: "ok" }
  | { configured: true; ok: false; reason: "quota_exhausted"; message: string }
  | { configured: true; ok: false; reason: "error"; message: string };

/**
 * Live check: create a test_mode conversation (0 minute billed when allowed).
 * Today Tavus still returns 402 when the plan has 0 conversation minutes left.
 */
export async function checkTavusQuota(): Promise<TavusQuotaStatus> {
  if (!env.tavusExperimental() || !env.tavusApiKey()) {
    return { configured: false, ok: false, reason: "not_configured" };
  }
  try {
    const session = await createTavusInterviewSession({
      mode: "full",
      persona: "Audrey",
      faceId: defaultAgencyTavusFaceId(),
      faceCatalog: "agency",
      testMode: true,
      recorded: false,
      job: getDemoJobBrief(),
    });
    await stopTavusConversation(session.conversation_id);
    return { configured: true, ok: true, reason: "ok" };
  } catch (err) {
    if (isTavusQuotaError(err)) {
      return {
        configured: true,
        ok: false,
        reason: "quota_exhausted",
        message:
          "Minutes de conversation Tavus épuisées. Rechargez sur platform.tavus.io (Billing) pour réactiver la visio et la voix du visage.",
      };
    }
    return {
      configured: true,
      ok: false,
      reason: "error",
      message: err instanceof Error ? err.message : "Erreur Tavus.",
    };
  }
}
