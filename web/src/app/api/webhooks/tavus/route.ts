import { z } from "zod";
import { fail } from "@/lib/api";
import { getTranscript } from "@/lib/db";
import { getConversation, markTranscriptReceived, replaceAttemptTurns } from "@/lib/db/replay";
import { env } from "@/lib/env";
import { mergeConversationTurns, toTimedTurns, verifyTavusSignature } from "@/lib/tavus/transcript";

const eventSchema = z.object({
  event_type: z.string(),
  conversation_id: z.string(),
  properties: z.object({ transcript: z.unknown() }).partial().optional(),
});

const ignored = () => Response.json({ ok: true });

/** Receives the exact transcript of a finished Tavus conversation. */
export async function POST(req: Request) {
  const raw = await req.text();
  const secret = env.tavusCallbackSecret();
  if (!secret || !verifyTavusSignature(raw, req.headers.get("x-tavus-signature"), secret)) {
    return fail("Signature invalide.", 401);
  }

  let json: unknown = null;
  try {
    json = JSON.parse(raw);
  } catch {
    return fail("JSON invalide.");
  }
  const event = eventSchema.safeParse(json);
  if (!event.success || event.data.event_type !== "application.transcription_ready") return ignored();

  try {
    const link = await getConversation(event.data.conversation_id);
    if (!link || link.transcript_received_at) return ignored();

    const { session_id: sessionId, agency_id: agencyId, attempt_number: attempt } = link;
    const turns = toTimedTurns(event.data.properties?.transcript);
    if (turns.length) {
      const existing = await getTranscript(sessionId, attempt);
      const merged = mergeConversationTurns(existing, link.conversation_id, turns, { sessionId, agencyId, attempt });
      await replaceAttemptTurns(sessionId, agencyId, attempt, merged);
    }
    await markTranscriptReceived(link.conversation_id);
    return ignored();
  } catch (err) {
    console.error("[tavus] transcript not saved", { conversation: event.data.conversation_id, err });
    return fail("Transcription non enregistrée.", 500);
  }
}
