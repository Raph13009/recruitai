import "server-only";
import { ElevenLabsClient } from "@elevenlabs/elevenlabs-js";
import { env, requireEnv } from "@/lib/env";
import { buildResumeNote } from "@/lib/interview/prompt";
import type { CandidateMemory } from "@/lib/interview/memory";
import { resolveSystemInstruction } from "@/lib/interview/system-instruction";
import type { JobBrief } from "@/lib/job";
import { resolveLabElevenLabsVoice } from "@/lib/elevenlabs/voices";
import { openaiInterviewTools } from "@/lib/openai/tools";
import type { OpenAiRealtimeSessionPayload } from "@/lib/openai/realtime-session";

export const ELEVENLABS_REALTIME_MODEL = "eleven_realtime_v1_max";
export const ELEVENLABS_WS_URL = "wss://api.elevenlabs.io/v1/convai/realtime";

/**
 * Mint an ephemeral ElevenLabs Realtime client secret (OpenAI-compatible wire protocol).
 * Browser reuses OpenAiRealtimeEngine with `ws_url` pointed at ElevenLabs.
 */
export async function createElevenLabsRealtimeSession(input: {
  job: JobBrief;
  persona: string;
  voice: string;
  resume?: CandidateMemory;
}): Promise<OpenAiRealtimeSessionPayload> {
  const apiKey = requireEnv(env.elevenLabsApiKey(), "ELEVENLABS_API_KEY");
  const voice = resolveLabElevenLabsVoice(input.voice);
  const instructions =
    resolveSystemInstruction(input.job, input.persona, input.voice) +
    (input.resume ? buildResumeNote(input.resume) : "") +
    "\n\nPAROLE (obligatoire)\n" +
    "- Tu parles uniquement en français de France (métropolitain), jamais en anglais.\n" +
    "- Conversation fluide et humaine : une idée = une phrase complète, puis tu attends.\n" +
    "- Ne te coupe jamais au milieu d'une phrase. Ne redémarre pas avec « D'accord » / « Oui » si tu viens déjà de parler.\n" +
    "- Une seule question à la fois. Pas de double démarrage, pas de redite.\n" +
    "- Ne reformule jamais une question déjà posée dans le même entretien : si c'est répondu, passe à l'objectif suivant.\n" +
    "- Dispo / date de début : une réponse courte (« tout de suite », un jour) suffit — ne redemande pas la date derrière.";

  // Low eagerness: wait for a real end of turn (less mid-sentence self-cuts with avatar echo).
  const turnDetection = { type: "semantic_vad" as const, eagerness: "low" as const };

  const session = {
    type: "realtime" as const,
    model: ELEVENLABS_REALTIME_MODEL,
    instructions,
    output_modalities: ["audio"] as string[],
    tools: openaiInterviewTools(),
    tool_choice: "auto",
    audio: {
      input: {
        format: { type: "audio/pcm" as const, rate: 24000 as const },
        turn_detection: turnDetection,
        transcription: { language: "fr" },
      },
      output: {
        format: { type: "audio/pcm" as const },
        voice,
      },
    },
  };

  const client = new ElevenLabsClient({ apiKey });
  const minted = await client.conversationalAi.realtime.createClientSecret({
    session: {
      type: "realtime",
      model: ELEVENLABS_REALTIME_MODEL,
      instructions,
      outputModalities: ["audio"],
      tools: openaiInterviewTools(),
      toolChoice: "auto",
      audio: {
        input: {
          format: { type: "audio/pcm", rate: 24000 },
          turnDetection,
        },
        output: {
          format: { type: "audio/pcm" },
          voice,
        },
      },
    },
    expiresAfter: { anchor: "created_at", seconds: 600 },
  });

  const value =
    (minted as { value?: string }).value ??
    (minted as { clientSecret?: { value?: string } }).clientSecret?.value;
  if (!value) throw new Error("Jeton ElevenLabs Realtime indisponible.");

  return {
    provider: "openai-realtime",
    model: ELEVENLABS_REALTIME_MODEL,
    client_secret: value,
    expires_at: (minted as { expiresAt?: number }).expiresAt ?? null,
    session,
    voice,
    ws_url: ELEVENLABS_WS_URL,
  };
}
