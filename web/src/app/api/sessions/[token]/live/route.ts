import { z } from "zod";
import { fail, handleError, readJson } from "@/lib/api";
import { getSessionContext, markStarted } from "@/lib/db";
import { env } from "@/lib/env";
import { createLiveToken } from "@/lib/gemini/token";
import { plannedExperience } from "@/lib/interview/experience";
import { voiceGender } from "@/lib/interview/voices";
import { createAvatarSessionToken, type AvatarSessionInfo } from "@/lib/liveavatar/client";
import { createOpenAiRealtimeSession } from "@/lib/openai/realtime-session";

const MAX_RECONNECTS = 3;

const bodySchema = z.object({ video: z.boolean().optional() });

/**
 * Candidate interview live mint. Lab stacks live only under `/api/lab/*`
 * and must not override agency interviewer settings here.
 */
export async function POST(req: Request, ctx: RouteContext<"/api/sessions/[token]/live">) {
  const { token } = await ctx.params;
  const found = await getSessionContext(token);
  if (!found) return fail("Lien d'entretien invalide.", 404);
  const { session, brief, agency } = found;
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

  const interviewer = agency.interviewer;
  const persona = interviewer.persona_name;
  const planned = plannedExperience(interviewer);

  if (planned.engine === "demo") {
    await markStarted(token, "audio", "demo");
    return Response.json({ engine: "demo", persona, masculineVoice: voiceGender(interviewer.voice) === "m" });
  }

  const voice = interviewer.voice || env.geminiVoice();
  const freshAttempt = session.status === "completed";
  const resumed = !freshAttempt && session.live_starts > 0 && session.engine === "gemini";

  let avatar: AvatarSessionInfo | null = null;
  let notice: string | null = null;
  const wantVideo = body.data.video !== false && planned.video;

  if (wantVideo) {
    try {
      avatar = await createAvatarSessionToken({ avatarId: interviewer.avatar_id });
    } catch {
      notice = "L'avatar vidéo n'est pas disponible pour le moment. L'entretien continue en audio.";
    }
  }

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
      });
      await markStarted(token, avatar ? "avatar" : "audio", "gemini");
      return Response.json({
        engine: "openai",
        persona,
        voice: openai.voice,
        resumed,
        openai,
        avatar: avatar && { sessionToken: avatar.sessionToken, sandbox: avatar.sandbox },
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
    });
    await markStarted(token, avatar ? "avatar" : "audio", "gemini");
    return Response.json({
      engine: "gemini",
      persona,
      voice,
      resumed,
      gemini: { token: live.token, model: live.model, config: live.config },
      avatar: avatar && { sessionToken: avatar.sessionToken, sandbox: avatar.sandbox },
      notice,
    });
  } catch (err) {
    return handleError(err);
  }
}
