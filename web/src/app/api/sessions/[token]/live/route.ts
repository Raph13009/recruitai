import { cookies } from "next/headers";
import { z } from "zod";
import { fail, handleError, readJson } from "@/lib/api";
import { getSessionContext, markStarted } from "@/lib/db";
import { env } from "@/lib/env";
import { createLiveToken } from "@/lib/gemini/token";
import { plannedExperience } from "@/lib/interview/experience";
import { voiceGender } from "@/lib/interview/voices";
import { createAvatarSessionToken, type AvatarSessionInfo } from "@/lib/liveavatar/client";
import { createElevenLabsRealtimeSession } from "@/lib/elevenlabs/realtime-session";
import { createOpenAiRealtimeSession } from "@/lib/openai/realtime-session";
import { LAB_COOKIE, parseLabPreference, type LabPreference } from "@/lib/tavus/lab";
import { createTavusInterviewSession } from "@/lib/tavus/session";

const MAX_RECONNECTS = 3;

const bodySchema = z.object({ video: z.boolean().optional() });

async function readLab(): Promise<LabPreference | null> {
  // Lab cookie is for local / test hosts. Production stays on agency defaults unless explicitly allowed.
  if (env.isProduction() && !env.tavusAllowProduction()) return null;
  const jar = await cookies();
  return parseLabPreference(jar.get(LAB_COOKIE)?.value);
}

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
  const lab = await readLab();

  if (planned.engine === "demo") {
    await markStarted(token, "audio", "demo");
    return Response.json({ engine: "demo", persona, masculineVoice: voiceGender(interviewer.voice) === "m" });
  }

  const voice = lab?.voiceId || interviewer.voice || env.geminiVoice();
  const freshAttempt = session.status === "completed";
  const resumed = !freshAttempt && session.live_starts > 0 && session.engine === "gemini";

  // --- Experimental Tavus Full Pipeline ---
  if (lab?.engine === "tavus_full" && env.tavusApiKey() && env.tavusExperimental()) {
    try {
      const tavus = await createTavusInterviewSession({
        mode: "full",
        job: brief,
        persona,
        faceId: lab.avatarId ?? lab.faceId,
        resume: resumed ? session.memory : undefined,
      });
      await markStarted(token, "avatar", "gemini");
      return Response.json({
        engine: "tavus_full",
        persona,
        resumed,
        tavus,
        notice: null,
      });
    } catch (err) {
      console.error("[live] tavus_full failed, falling back", err);
    }
  }

  let avatar: AvatarSessionInfo | null = null;
  let notice: string | null = null;
  let tavusEcho: Awaited<ReturnType<typeof createTavusInterviewSession>> | null = null;

  const wantVideo = body.data.video !== false && lab?.avatarProvider !== "none";
  const wantTavusEcho =
    lab?.engine === "openai_tavus_echo" &&
    Boolean(env.tavusApiKey()) &&
    Boolean(env.openaiApiKey()) &&
    env.tavusExperimental();

  if (wantTavusEcho && wantVideo) {
    try {
      tavusEcho = await createTavusInterviewSession({
        mode: "echo",
        job: brief,
        persona,
        faceId: lab?.avatarId ?? lab?.faceId,
        resume: resumed ? session.memory : undefined,
      });
    } catch (err) {
      notice = "Avatar Tavus Echo indisponible. Tentative avec LiveAvatar.";
      console.error("[live] tavus echo failed", err);
    }
  }

  const wantLiveAvatar =
    !tavusEcho &&
    wantVideo &&
    (lab?.avatarProvider === "liveavatar" || (!lab && planned.video));

  if (wantLiveAvatar) {
    try {
      const avatarId = lab?.avatarProvider === "liveavatar" ? lab.avatarId : interviewer.avatar_id;
      avatar = await createAvatarSessionToken({ avatarId });
    } catch {
      notice = notice ?? "L'avatar vidéo n'est pas disponible pour le moment. L'entretien continue en audio.";
    }
  }

  const wantElevenLabs =
    Boolean(env.elevenLabsApiKey()) && lab?.voiceProvider === "elevenlabs";

  if (wantElevenLabs && lab) {
    try {
      const openai = await createElevenLabsRealtimeSession({
        job: brief,
        persona,
        voice: lab.voiceId || env.elevenLabsVoiceId() || voice,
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
        notice: notice ?? "Lab · ElevenLabs Realtime",
      });
    } catch (err) {
      notice =
        (notice ? `${notice} ` : "") +
        "ElevenLabs Realtime indisponible : bascule sur OpenAI / Gemini.";
      console.error("[live] elevenlabs realtime failed, falling back", err);
    }
  }

  const wantOpenAi =
    Boolean(env.openaiApiKey()) &&
    (!env.isProduction() || Boolean(lab)) &&
    (lab
      ? lab.voiceProvider === "openai" || lab.engine === "openai_tavus_echo"
      : env.interviewVoiceProvider() === "openai");

  if (wantOpenAi) {
    try {
      const openai = await createOpenAiRealtimeSession({
        job: brief,
        persona,
        voice,
        resume: resumed ? session.memory : undefined,
      });
      await markStarted(token, tavusEcho || avatar ? "avatar" : "audio", "gemini");
      return Response.json({
        engine: "openai",
        persona,
        voice: openai.voice,
        resumed,
        openai,
        avatar: avatar && { sessionToken: avatar.sessionToken, sandbox: avatar.sandbox },
        tavusEcho,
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
