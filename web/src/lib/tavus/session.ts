import "server-only";
import { resumeGreeting, type CandidateIdentity } from "@/lib/interview/greeting";
import type { CandidateMemory } from "@/lib/interview/memory";
import { buildOpeningLine, buildResumeNote, recordingNote, TAVUS_PAL_PROMPT } from "@/lib/interview/prompt";
import { resolveSystemInstruction } from "@/lib/interview/system-instruction";
import type { JobBrief } from "@/lib/job";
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

const SPOKEN_OPENING_NOTE = `

## Ouverture déjà prononcée
Ta phrase d'ouverture est prononcée automatiquement au début de l'appel, avec la première question. Ne la répète pas, ne te présente pas une deuxième fois, et ne salue pas une deuxième fois. Dès que le candidat parle, réponds.`;

const HANG_UP_NOTE = `

## Raccrochage obligatoire (outil système Tavus — priorité absolue)
Quand le candidat veut arrêter (« je dois y aller », « on se revoit plus tard », « au revoir », stop) OU à la fin normale :
1. Une seule phrase courte : remerciement + au revoir. Termine cette phrase jusqu'au bout, sans t'interrompre.
2. Seulement après avoir dit l'au revoir en entier, appelle une seule fois l'outil système end_call pour fermer l'appel.
Sans end_call, la visio reste ouverte : c'est une erreur. Ne repose aucune question après l'au revoir.`;

export async function createTavusInterviewSession(input: {
  mode: TavusMode;
  job: JobBrief;
  persona: string;
  faceId?: string | null;
  resume?: CandidateMemory;
  candidate?: CandidateIdentity | null;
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

  const opening = input.resume ? resumeGreeting(input.candidate) : buildOpeningLine(input.job, input.persona, input.candidate);
  const context =
    resolveSystemInstruction(input.job, input.persona, undefined, input.candidate) +
    (input.resume ? buildResumeNote(input.resume) : "") +
    recordingNote(input.recorded) +
    SPOKEN_OPENING_NOTE +
    HANG_UP_NOTE;

  const { fullPalId, echoPalId } = await ensureRecruitAiPals(TAVUS_PAL_PROMPT);
  const palId = input.mode === "echo" ? echoPalId : fullPalId;

  const conversation = await createConversation({
    pal_id: palId,
    face_id: faceId,
    conversation_name: `RecruitAI · ${input.job.job_title}`.slice(0, 80),
    conversational_context: context,
    custom_greeting: input.mode === "full" ? opening : undefined,
    test_mode: input.testMode === true,
    // No emotion recognition, unless the PAL explicitly asks for it.
    policy: "eu",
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
