import { z } from "zod";
import { handleError, readJson } from "@/lib/api";
import { stopTavusConversation } from "@/lib/tavus/session";

const bodySchema = z.object({
  conversation_id: z.string().min(1),
});

/** Lab: end Tavus conversation after goodbye / mid-interview leave. */
export async function POST(req: Request) {
  const body = await readJson(req, bodySchema);
  if ("error" in body) return body.error;

  try {
    await stopTavusConversation(body.data.conversation_id);
    return Response.json({ ok: true });
  } catch (err) {
    return handleError(err);
  }
}
