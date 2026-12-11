import { z } from "zod";
import { fail, handleError, readJson } from "@/lib/api";
import { getSessionByToken } from "@/lib/db";
import { stopTavusConversation } from "@/lib/tavus/session";

const bodySchema = z.object({
  conversation_id: z.string().min(1),
});

/** Ends the Tavus conversation so the replica fully hangs up (minutes stop). */
export async function POST(req: Request, ctx: RouteContext<"/api/sessions/[token]/tavus-end">) {
  const { token } = await ctx.params;
  const session = await getSessionByToken(token);
  if (!session) return fail("Lien d'entretien invalide.", 404);

  const body = await readJson(req, bodySchema);
  if ("error" in body) return body.error;

  try {
    await stopTavusConversation(body.data.conversation_id);
    return Response.json({ ok: true });
  } catch (err) {
    return handleError(err);
  }
}
