import "server-only";
import type { CandidateMemory } from "@/lib/interview/memory";
import { buildOpeningLine, buildResumeNote, buildTavusPalSystemPrompt, recordingNote } from "@/lib/interview/prompt";
import { resolveSystemInstruction } from "@/lib/interview/system-instruction";
import type { JobBrief } from "@/lib/job";
import { getPromptPack } from "@/lib/prompt-packs/registry";
import { createConversation, endConversation, type TavusConversation } from "@/lib/tavus/client";
import {
  defaultAgencyTavusFaceId,
  defaultLabTavusFaceId,
  listAgencyTavusFaces,
  listSelectableTavusFaces,
} from "@/lib/tavus/faces";
import { ensureRecruitAiPals } from "@/lib/tavus/pals";
import { env } from "@/lib/env";

export type TavusMode = "full" | "echo";
export type TavusFaceCatalog = "lab" | "agency";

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
  /** Lab = Audrey/Thomas ; agency = catalogue réglages. */
  faceCatalog?: TavusFaceCatalog;
  /** Dry-run: create ended conversation, no join / no spend. */
  testMode?: boolean;
  /** True when the browser records this call with the candidate's agreement. */
  recorded: boolean;
  /** Where Tavus sends the transcript after the call. */
  callback?: { callback_url: string; callback_secret: string } | null;
}): Promise<TavusLivePayload> {
  if (env.isProduction() && !env.tavusAllowProduction()) {
    throw new Error("Visio intégrée désactivée en production.");
  }
  if (!env.tavusApiKey()) throw new Error("Service visio non configuré.");

  const catalog = input.faceCatalog ?? "lab";
  const faces = catalog === "agency" ? await listAgencyTavusFaces() : await listSelectableTavusFaces();
  const fallback = catalog === "agency" ? defaultAgencyTavusFaceId() : defaultLabTavusFaceId();
  const faceId =
    input.faceId && faces.some((f) => f.id === input.faceId) ? input.faceId : faces[0]?.id ?? fallback;
  if (!faceId) throw new Error("Aucun visage disponible sur ce compte.");

  // Keep hang-up rules in BOTH pal system_prompt (head) and context (tail) — packs are truncated.
  const hangupDirective = `

---
## Raccrochage obligatoire (outil système Tavus — priorité absolue)
Quand le candidat veut arrêter (« je dois y aller », « on se revoit plus tard », « au revoir », stop) OU à la fin normale :
1. Une seule phrase courte : remerciement + au revoir.
2. Appelle IMMÉDIATEMENT l'outil système end_call (une seule fois) pour COUPER l'appel vidéo.
Sans end_call, la visio reste ouverte : c'est une erreur. Ne repose aucune question après l'au revoir.
`;

  const baseInstruction =
    hangupDirective +
    resolveSystemInstruction(input.job, input.persona) +
    (input.resume ? buildResumeNote(input.resume) : "") +
    "\n\nTu parles uniquement en français. Perception visuelle et analyse émotionnelle désactivées.";

  // Prompt packs are long (~23k): put head in PAL system_prompt (12k) and tail in context (8k).
  const PAL_LIMIT = 12_000;
  const CTX_LIMIT = 8_000;
  // The PAL is shared by all interviews, so what is true for this call only goes in the context.
  const contextEnd = recordingNote(input.recorded) + hangupDirective;
  const tailBudget = CTX_LIMIT - contextEnd.length;
  const usesPack = Boolean(getPromptPack(input.job.prompt_pack_id ?? input.job.scenario_id));
  const palPrompt = usesPack
    ? baseInstruction.slice(0, PAL_LIMIT)
    : hangupDirective + buildTavusPalSystemPrompt(input.persona);
  const packTail = usesPack
    ? baseInstruction.slice(PAL_LIMIT, PAL_LIMIT + tailBudget)
    : baseInstruction.slice(0, tailBudget);
  const context = `${packTail}${contextEnd}`;

  const { fullPalId, echoPalId } = await ensureRecruitAiPals(palPrompt);
  const palId = input.mode === "echo" ? echoPalId : fullPalId;

  const opening = buildOpeningLine(input.job, input.persona);

  const conversation = await createConversation({
    pal_id: palId,
    face_id: faceId,
    conversation_name: `RecruitAI · ${input.job.job_title}`.slice(0, 80),
    conversational_context: context,
    custom_greeting: input.mode === "full" ? opening : undefined,
    test_mode: input.testMode === true,
    ...input.callback,
    properties: {
      max_call_duration: TRIAL_MAX_SECONDS,
      participant_left_timeout: 30,
      participant_absent_timeout: 180,
      enable_recording: false,
      enable_closed_captions: false,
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
