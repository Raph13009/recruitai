import { z } from "zod";
import { fail, readJson } from "@/lib/api";
import { CLOSED_LINK, isClosedLink } from "@/lib/ats/links";
import { appendTranscript, getSessionByToken } from "@/lib/db";
import { getConversation } from "@/lib/db/replay";

// Text only: these turns never carry audio or video.
const bodySchema = z.object({
  turns: z
    .array(z.object({ role: z.enum(["agent", "candidate"]), text: z.string().trim().min(1).max(2000) }))
    .min(1)
    .max(50),
  conversation_id: z.string().max(200).optional(),
});

export async function POST(req: Request, ctx: RouteContext<"/api/sessions/[token]/transcript">) {
  const { token } = await ctx.params;
  const session = await getSessionByToken(token);
  if (!session) return fail("Lien d'entretien invalide.", 404);
  if (isClosedLink(session)) return fail(CLOSED_LINK, 410);
  if (session.status === "completed") return fail("Entretien déjà terminé.", 409);

  const body = await readJson(req, bodySchema);
  if ("error" in body) return body.error;

  const { turns, conversation_id } = body.data;
  const found = conversation_id ? await getConversation(conversation_id) : null;
  const link = found?.session_id === session.id ? found : null;
  // The exact transcript already holds this turn.
  if (link?.transcript_received_at) return Response.json({ ok: true, count: 0 });
  return Response.json({ ok: true, count: await appendTranscript(token, turns, link?.conversation_id) });
}
