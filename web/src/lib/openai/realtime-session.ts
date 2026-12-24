import "server-only";
import { env, requireEnv } from "@/lib/env";
import type { CandidateIdentity } from "@/lib/interview/greeting";
import type { CandidateMemory } from "@/lib/interview/memory";
import { buildResumeNote, recordingNote } from "@/lib/interview/prompt";
import { resolveSystemInstruction } from "@/lib/interview/system-instruction";
import type { JobBrief } from "@/lib/job";
import { resolveOpenAiVoice } from "@/lib/interview/openai-voices";
import { openaiInterviewTools } from "@/lib/openai/tools";

export const OPENAI_REALTIME_MODEL = "gpt-realtime-2.1-mini";

export type OpenAiRealtimeSessionPayload = {
  provider: "openai-realtime";
  model: string;
  /** Ephemeral client secret for the browser WebSocket (never the project key). */
  client_secret: string;
  expires_at: number | null;
  /** Session config the browser applies via session.update after connect. */
  session: Record<string, unknown>;
  voice: string;
  ws_url: string;
};

/**
 * Creates an ephemeral Realtime client secret locked to our interview session config.
 * Docs: POST /v1/realtime/client_secrets
 */
export async function createOpenAiRealtimeSession(input: {
  job: JobBrief;
  persona: string;
  /** Agency voice setting (OpenAI id like `coral`, or legacy Gemini name mapped automatically). */
  voice: string;
  resume?: CandidateMemory;
  candidate?: CandidateIdentity | null;
  /** True when the browser records this call with the candidate's agreement. */
  recorded: boolean;
}): Promise<OpenAiRealtimeSessionPayload> {
  const apiKey = requireEnv(env.openaiApiKey(), "OPENAI_API_KEY");
  const voice = resolveOpenAiVoice(input.voice);
  const instructions =
    resolveSystemInstruction(input.job, input.persona, input.voice, input.candidate) +
    (input.resume ? buildResumeNote(input.resume) : "") +
    recordingNote(input.recorded) +
    "\n\nPAROLE (obligatoire)\n" +
    "- Tu parles uniquement en français de France (métropolitain), jamais en anglais.\n" +
    "- Accent français natif uniquement : aucune teinte américaine, britannique ou canadienne.\n" +
    "- Prononce comme une recruteuse française : liaisons naturelles, débit vif et conversationnel (pas lent, pas monocorde).\n" +
    "- Phrases courtes, enchaîne vite après le candidat. Tu peux être interrompue : s'il parle, laisse-le puis reprends.";

  const session = {
    type: "realtime",
    model: OPENAI_REALTIME_MODEL,
    instructions,
    output_modalities: ["audio"],
    tools: openaiInterviewTools(),
    tool_choice: "auto",
    audio: {
      input: {
        format: { type: "audio/pcm", rate: 24000 },
        // Interruptible French interview: barge-in when the candidate speaks.
        // create_response stays true for mic turns; the client must NOT also
        // response.create for those turns (only kickoff / typed / tool outputs).
        turn_detection: {
          type: "server_vad",
          threshold: 0.55,
          prefix_padding_ms: 300,
          silence_duration_ms: 450,
          create_response: true,
          interrupt_response: true,
        },
        transcription: { model: "gpt-4o-mini-transcribe", language: "fr" },
      },
      output: {
        format: { type: "audio/pcm", rate: 24000 },
        voice,
        speed: 1,
      },
    },
  };

  const res = await fetch("https://api.openai.com/v1/realtime/client_secrets", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      expires_after: { anchor: "created_at", seconds: 600 },
      session,
    }),
  });

  const data = (await res.json().catch(() => ({}))) as {
    value?: string;
    client_secret?: { value?: string; expires_at?: number };
    expires_at?: number;
    error?: { message?: string };
  };
  if (!res.ok) {
    throw new Error(data.error?.message ?? `OpenAI client_secret HTTP ${res.status}`);
  }
  const clientSecret = data.value ?? data.client_secret?.value;
  if (!clientSecret) throw new Error("Jeton OpenAI Realtime indisponible.");

  return {
    provider: "openai-realtime",
    model: OPENAI_REALTIME_MODEL,
    client_secret: clientSecret,
    expires_at: data.expires_at ?? data.client_secret?.expires_at ?? null,
    session,
    voice,
    // Browser connects with the ephemeral secret; model is already bound in the secret when possible.
    ws_url: `wss://api.openai.com/v1/realtime?model=${encodeURIComponent(OPENAI_REALTIME_MODEL)}`,
  };
}
