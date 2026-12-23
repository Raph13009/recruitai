import "server-only";
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import type { TranscriptRole, TranscriptTurn } from "@/lib/db/types";
import { env } from "@/lib/env";

/** Same limit as the `transcripts.text` column. */
const MAX_TEXT = 2000;

const ROLES: Record<string, TranscriptRole> = {
  user: "candidate", assistant: "agent", pal: "agent", replica: "agent",
};

export interface TimedTurn {
  role: TranscriptRole;
  text: string;
  started_at: string | null;
  duration_seconds: number | null;
}

/** Checks `X-Tavus-Signature` against the raw request body. */
export function verifyTavusSignature(rawBody: string, signature: string | null, secret: string): boolean {
  const expected = Buffer.from(createHmac("sha256", secret).update(rawBody, "utf8").digest("hex"));
  const actual = Buffer.from(signature ?? "");
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

function splitText(text: string): string[] {
  const chunks: string[] = [];
  let rest = text;
  while (rest.length > MAX_TEXT) {
    const cut = rest.lastIndexOf(" ", MAX_TEXT - 1) + 1 || MAX_TEXT;
    chunks.push(rest.slice(0, cut));
    rest = rest.slice(cut);
  }
  return [...chunks, rest];
}

const finite = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : null);

/** Reads the transcript of a Tavus event. Unknown roles and empty turns are left out. */
export function toTimedTurns(transcript: unknown): TimedTurn[] {
  if (!Array.isArray(transcript)) return [];
  return transcript.flatMap((entry: Record<string, unknown> | null) => {
    const role = ROLES[String(entry?.role)];
    const text = typeof entry?.content === "string" ? entry.content.trim() : "";
    if (!role || !text) return [];
    const seconds = finite(entry?.timestamp);
    const started_at = seconds ? new Date(seconds * 1000).toISOString() : null;
    return splitText(text).map((part) => ({
      role, text: part, started_at, duration_seconds: finite(entry?.duration),
    }));
  });
}

/** The attempt's turns, with those of one conversation replaced by the timed ones. */
export function mergeConversationTurns(
  existing: TranscriptTurn[],
  conversationId: string,
  turns: TimedTurn[],
  owner: { sessionId: string; agencyId: string; attempt: number },
): TranscriptTurn[] {
  const now = new Date().toISOString();
  const timed = turns.map((turn) => ({
    id: randomUUID(), session_id: owner.sessionId, agency_id: owner.agencyId, attempt_number: owner.attempt, seq: 0,
    created_at: turn.started_at ?? now, conversation_id: conversationId, ...turn,
  }));
  const time = (t: TranscriptTurn) => new Date(t.started_at ?? t.created_at).getTime();
  return [...existing.filter((t) => t.conversation_id !== conversationId), ...timed]
    .sort((a, b) => time(a) - time(b))
    .map((t, i) => ({ ...t, seq: i + 1 }));
}

/** Where Tavus sends the transcript. null when this server cannot receive it. */
export function tavusCallback(): { callback_url: string; callback_secret: string } | null {
  const secret = env.tavusCallbackSecret();
  const origin = env.publicAppUrl()?.replace(/\/+$/, "");
  if (!secret || !origin?.startsWith("https://")) return null;
  return { callback_url: `${origin}/api/webhooks/tavus`, callback_secret: secret };
}
