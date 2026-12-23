import { z } from "zod";
import { fail, handleError, readJson, recruiterOr401 } from "@/lib/api";
import { canManageAgency } from "@/lib/auth/permissions";
import { env } from "@/lib/env";
import { getDemoJobBrief } from "@/lib/job";
import { createTavusInterviewSession, stopTavusConversation } from "@/lib/tavus/session";

const bodySchema = z.object({
  mode: z.enum(["full", "echo"]),
  faceId: z.string().optional(),
  /** Default true: create conversation without joining (no minute spend). */
  testMode: z.boolean().optional().default(true),
});

/**
 * Owner-only dry probe. testMode=true (default) does not consume conversation minutes.
 * Real joins require explicit testMode=false — still ask before using paid credits.
 */
export async function POST(req: Request) {
  const auth = await recruiterOr401();
  if ("error" in auth) return auth.error;
  if (!canManageAgency(auth.recruiter.role)) return fail("Accès refusé.", 403);
  if (!env.tavusExperimental() || !env.tavusApiKey()) return fail("Tavus non configuré.", 503);

  const parsed = await readJson(req, bodySchema);
  if ("error" in parsed) return parsed.error;

  if (parsed.data.testMode === false) {
    return fail(
      "Les conversations facturées nécessitent une autorisation explicite. Relancez avec testMode=true, ou confirmez en chat avant un essai payant.",
      402,
    );
  }

  try {
    const started = performance.now();
    const session = await createTavusInterviewSession({
      mode: parsed.data.mode,
      faceId: parsed.data.faceId,
      persona: "Camille",
      testMode: true,
      recorded: false,
      job: getDemoJobBrief(),
    });
    const initMs = Math.round(performance.now() - started);
    // test_mode conversations are already ended — still call end for hygiene.
    await stopTavusConversation(session.conversation_id);
    return Response.json({
      ok: true,
      test_mode: true,
      init_ms: initMs,
      conversation_id: session.conversation_id,
      face_id: session.face_id,
      pal_id: session.pal_id,
      mode: session.mode,
      note: "Aucune minute consommée (test_mode). Les latences live (1ʳᵉ parole, P95) se mesurent uniquement sur un vrai join autorisé.",
    });
  } catch (err) {
    return handleError(err);
  }
}
