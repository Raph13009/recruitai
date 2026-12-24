import { z } from "zod";
import { fail, handleError, readJson } from "@/lib/api";
import { CLOSED_LINK, isClosedLink } from "@/lib/ats/links";
import { getSessionContext, markStarted } from "@/lib/db";
import { candidateIdentity } from "@/lib/db/helpers";
import { linkConversation, saveConsent } from "@/lib/db/replay";
import { env } from "@/lib/env";
import { createLiveToken } from "@/lib/gemini/token";
import { plannedExperience } from "@/lib/interview/experience";
import { resolveAgencyVisioRuntime } from "@/lib/interview/runtime";
import { voiceGender } from "@/lib/interview/voices";
import { createOpenAiRealtimeSession } from "@/lib/openai/realtime-session";
import { jobPack } from "@/lib/prompt-packs/registry";
import { purgeSessionRecordings } from "@/lib/recording/lifecycle";
import { CONSENT_TEXT_VERSION, currentAttempt, recordingAvailable } from "@/lib/recording/policy";
import { isTavusQuotaError } from "@/lib/tavus/client";
import { createTavusInterviewSession } from "@/lib/tavus/session";
import { tavusCallback } from "@/lib/tavus/transcript";

const MAX_RECONNECTS = 3;

const bodySchema = z.object({
  video: z.boolean().optional(),
  /** The candidate's answer to the recording question. Absent when the page did not ask. */
  recording: z.object({ accepted: z.boolean(), camera: z.boolean() }).optional(),
});

/**
 * Candidate interview live mint from a job invite.
 * System prompt = job prompt pack (Fideliance, …).
 * Visio = Tavus Full with the face chosen in Réglages.
 */
export async function POST(req: Request, ctx: RouteContext<"/api/sessions/[token]/live">) {
  const { token } = await ctx.params;
  const found = await getSessionContext(token);
  if (!found) return fail("Lien d'entretien invalide.", 404);
  const { session, job, brief, agency } = found;
  if (isClosedLink(session)) return fail(CLOSED_LINK, 410);
  const maxAttempts = session.max_attempts ?? 1;
  const attemptsUsed = session.attempts_used ?? 0;
  if (session.status === "completed" && attemptsUsed >= maxAttempts) {
    return fail(
      maxAttempts <= 1
        ? "Cet entretien est déjà terminé. Demandez une nouvelle invitation à l'agence."
        : "Toutes les tentatives de ce lien ont été utilisées. Demandez une nouvelle invitation à l'agence.",
      409,
    );
  }
  if (session.status === "in_progress" && session.live_starts >= MAX_RECONNECTS) {
    return fail("Trop de reconnexions pour cet entretien. Demandez un nouveau lien à l'agence.", 429);
  }

  const body = await readJson(req, bodySchema);
  if ("error" in body) return body.error;

  let recorded = false;
  if (body.data.recording) {
    const { accepted, camera } = body.data.recording;
    // Without a stored choice the recording cannot start, but the interview must.
    const stored = await saveConsent({
      session_id: session.id, agency_id: session.agency_id, attempt_number: currentAttempt(session),
      accepted, camera, text_version: CONSENT_TEXT_VERSION, decided_at: new Date().toISOString(),
    }).then(() => true, (err) => {
      console.error("[live] recording choice not stored", err);
      return false;
    });
    recorded = stored && accepted && camera && recordingAvailable(job);
    if (!accepted) {
      await purgeSessionRecordings(session.id, "manual", currentAttempt(session))
        .catch((err) => console.error("[live] earlier parts not deleted", err));
    }
  }

  const interviewer = agency.interviewer;
  const runtime = resolveAgencyVisioRuntime(interviewer);
  const persona = runtime.persona;
  const candidate = candidateIdentity(session);
  const planned = plannedExperience(interviewer);
  const pack = jobPack(brief);

  if (planned.engine === "demo") {
    await markStarted(token, "audio", "demo");
    return Response.json({ engine: "demo", persona, masculineVoice: voiceGender(interviewer.voice) === "m" });
  }

  const wantVideo = body.data.video !== false && planned.video;

  // Primary path: Tavus Full + job system prompt + face from Réglages.
  let tavusFallbackNotice: string | null = null;
  if (wantVideo && runtime.useTavusFull && runtime.faceId) {
    try {
      const callback = tavusCallback();
      const tavus = await createTavusInterviewSession({
        mode: "full",
        job: brief,
        persona,
        faceId: runtime.faceId,
        faceCatalog: "agency",
        resume: session.status === "in_progress" ? session.memory : undefined,
        callback,
        recorded,
        candidate,
      });
      if (callback) {
        await linkConversation({
          conversation_id: tavus.conversation_id, session_id: session.id, agency_id: session.agency_id,
          attempt_number: currentAttempt(session), created_at: new Date().toISOString(),
        }).catch((err) => console.error("[live] exact transcript will be missing", err));
      }
      await markStarted(token, "avatar", "gemini");
      return Response.json({
        engine: "tavus_full",
        persona,
        resumed: false,
        tavus,
        notice: pack
          ? `Entretien « ${brief.job_title} » · prompts pack · visage ${persona}.`
          : null,
      });
    } catch (err) {
      const quota = isTavusQuotaError(err);
      console.error("[live] Tavus Full failed, falling back to audio", {
        jobId: session.job_id,
        packId: pack?.id ?? null,
        faceId: runtime.faceId,
        quota,
        err,
      });
      tavusFallbackNotice = quota
        ? `Visio indisponible : minutes Tavus épuisées (visage ${persona} non démarré). L’entretien continue en audio de secours — la voix n’est pas celle du visage choisi. Rechargez les minutes sur platform.tavus.io.`
        : `Visio indisponible (${err instanceof Error ? err.message : "erreur"}). L’entretien continue en audio de secours.`;
    }
  }

  const voice = interviewer.voice || env.geminiVoice();
  const freshAttempt = session.status === "completed";
  const resumed = !freshAttempt && session.live_starts > 0 && session.engine === "gemini";
  let notice: string | null =
    tavusFallbackNotice ??
    (wantVideo ? "La visio n'est pas disponible pour le moment. L'entretien continue en audio." : null);

  const wantOpenAi =
    Boolean(env.openaiApiKey()) &&
    !env.isProduction() &&
    env.interviewVoiceProvider() === "openai";

  if (wantOpenAi) {
    try {
      const openai = await createOpenAiRealtimeSession({
        job: brief,
        persona,
        voice,
        resume: resumed ? session.memory : undefined,
        recorded,
        candidate,
      });
      await markStarted(token, "audio", "gemini");
      return Response.json({
        engine: "openai",
        persona,
        voice: openai.voice,
        resumed,
        openai,
        avatar: null,
        notice,
      });
    } catch (err) {
      notice =
        (notice ? `${notice} ` : "") +
        "OpenAI Realtime indisponible : bascule sur Gemini Live.";
      console.error("[live] openai realtime failed, falling back to gemini", err);
    }
  }

  try {
    const live = await createLiveToken({
      job: brief,
      persona,
      voice,
      resume: resumed ? session.memory : undefined,
      recorded,
      candidate,
    });
    await markStarted(token, "audio", "gemini");
    return Response.json({
      engine: "gemini",
      persona,
      voice,
      resumed,
      gemini: { token: live.token, model: live.model, config: live.config },
      avatar: null,
      notice,
    });
  } catch (err) {
    return handleError(err);
  }
}
