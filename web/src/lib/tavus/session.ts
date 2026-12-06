import "server-only";
import type { CandidateMemory } from "@/lib/interview/memory";
import {
  buildOpeningLine,
  buildResumeNote,
  buildSystemInstruction,
  buildTavusPalSystemPrompt,
} from "@/lib/interview/prompt";
import type { JobBrief } from "@/lib/job";
import { createConversation, endConversation, type TavusConversation } from "@/lib/tavus/client";
import { defaultTavusFaceId, listSelectableTavusFaces } from "@/lib/tavus/faces";
import { ensureRecruitAiPals } from "@/lib/tavus/pals";
import { env } from "@/lib/env";

export type TavusMode = "full" | "echo";

export type TavusLivePayload = {
  provider: "tavus";
  mode: TavusMode;
  conversation_id: string;
  conversation_url: string;
  room_url: string | null;
  face_id: string;
  pal_id: string;
  /** Soft cap for trial conversations (seconds). */
  max_call_duration: number;
};

const TRIAL_MAX_SECONDS = 10 * 60;

export async function createTavusInterviewSession(input: {
  mode: TavusMode;
  job: JobBrief;
  persona: string;
  faceId?: string | null;
  resume?: CandidateMemory;
  /** Dry-run: create ended conversation, no join / no spend. */
  testMode?: boolean;
}): Promise<TavusLivePayload> {
  if (env.isProduction() && !env.tavusAllowProduction()) {
    throw new Error("Tavus expérimental désactivé en production.");
  }
  if (!env.tavusApiKey()) throw new Error("TAVUS_API_KEY manquant.");

  const faces = await listSelectableTavusFaces();
  const faceId = input.faceId && faces.some((f) => f.id === input.faceId) ? input.faceId : defaultTavusFaceId(faces);
  if (!faceId) throw new Error("Aucune Face Tavus disponible sur ce compte.");

  const { fullPalId, echoPalId } = await ensureRecruitAiPals(buildTavusPalSystemPrompt(input.persona));
  const palId = input.mode === "echo" ? echoPalId : fullPalId;

  const opening = buildOpeningLine(input.job, input.persona);
  const context =
    buildSystemInstruction(input.job, input.persona) +
    (input.resume ? buildResumeNote(input.resume) : "") +
    "\n\nTu parles uniquement en français. Perception visuelle et analyse émotionnelle désactivées.";

  const conversation = await createConversation({
    pal_id: palId,
    face_id: faceId,
    conversation_name: `RecruitAI · ${input.job.job_title}`.slice(0, 80),
    conversational_context: context.slice(0, 8_000),
    custom_greeting: input.mode === "full" ? opening : undefined,
    test_mode: input.testMode === true,
    properties: {
      max_call_duration: TRIAL_MAX_SECONDS,
      participant_left_timeout: 30,
      participant_absent_timeout: 180,
      enable_recording: false,
      enable_closed_captions: true,
      languages: ["fr"],
    },
  });

  return {
    provider: "tavus",
    mode: input.mode,
    conversation_id: conversation.conversation_id,
    conversation_url: conversation.conversation_url,
    room_url: conversation.room_url ?? null,
    face_id: faceId,
    pal_id: palId,
    max_call_duration: TRIAL_MAX_SECONDS,
  };
}

export async function stopTavusConversation(conversationId: string): Promise<void> {
  await endConversation(conversationId);
}

export type { TavusConversation };
