import { cookies } from "next/headers";
import { z } from "zod";
import { fail, handleError, readJson, recruiterOr401 } from "@/lib/api";
import { canManageAgency } from "@/lib/auth/permissions";
import { env } from "@/lib/env";
import { createElevenLabsRealtimeSession } from "@/lib/elevenlabs/realtime-session";
import { createLiveToken } from "@/lib/gemini/token";
import { labJobBrief, labPersona } from "@/lib/lab/config";
import { labMemoryReset } from "@/lib/lab/memory-store";
import { createAvatarSessionToken, type AvatarSessionInfo } from "@/lib/liveavatar/client";
import { createOpenAiRealtimeSession } from "@/lib/openai/realtime-session";
import { LAB_COOKIE, parseLabPreference } from "@/lib/tavus/lab";
import { createTavusInterviewSession } from "@/lib/tavus/session";

const bodySchema = z.object({ video: z.boolean().optional() });

/**
 * Ephemeral Lab live mint — no DB session, no agency interviewer settings.
 * Failures return the real error (no silent Gemini fallback when the Lab chose another stack).
 */
export async function POST(req: Request) {
  const auth = await recruiterOr401();
  if ("error" in auth) return auth.error;
  if (!canManageAgency(auth.recruiter.role)) return fail("Accès refusé.", 403);

  const jar = await cookies();
  const lab = parseLabPreference(jar.get(LAB_COOKIE)?.value);
  if (!lab) return fail("Préférence Lab manquante. Retourne sur /recruiter/lab et relance.", 400);

  const body = await readJson(req, bodySchema);
  if ("error" in body) return body.error;

  labMemoryReset();
  const brief = labJobBrief();
  const persona = labPersona(lab);
  const wantVideo = body.data.video !== false && lab.avatarProvider !== "none";

  try {
    if (lab.engine === "tavus_full") {
      if (!env.tavusApiKey() || !env.tavusExperimental()) {
        return fail("Tavus non configuré pour le Lab.", 503);
      }
      const tavus = await createTavusInterviewSession({
        mode: "full",
        job: brief,
        persona,
        faceId: lab.avatarId ?? lab.faceId,
      });
      return Response.json({
        engine: "tavus_full",
        persona,
        resumed: false,
        tavus,
        notice: null,
      });
    }

    let avatar: AvatarSessionInfo | null = null;
    let tavusEcho: Awaited<ReturnType<typeof createTavusInterviewSession>> | null = null;

    const wantTavusEcho =
      wantVideo &&
      (lab.engine === "openai_tavus_echo" || lab.engine === "elevenlabs_tavus_echo");

    if (wantTavusEcho) {
      if (!env.tavusApiKey() || !env.tavusExperimental()) {
        return fail("Tavus Echo non configuré (TAVUS_API_KEY / TAVUS_EXPERIMENTAL).", 503);
      }
      try {
        tavusEcho = await createTavusInterviewSession({
          mode: "echo",
          job: brief,
          persona,
          faceId: lab.avatarId ?? lab.faceId,
        });
      } catch (err) {
        console.error("[lab/live] tavus echo failed", err);
        return fail(
          `Avatar Tavus Echo impossible: ${err instanceof Error ? err.message : "erreur"}`,
          502,
        );
      }
    }

    if (!tavusEcho && wantVideo && lab.avatarProvider === "liveavatar") {
      if (!env.liveAvatarApiKey()) return fail("LIVEAVATAR_API_KEY manquant.", 503);
      try {
        avatar = await createAvatarSessionToken({ avatarId: lab.avatarId });
      } catch (err) {
        return fail(
          `Avatar LiveAvatar impossible: ${err instanceof Error ? err.message : "erreur"}`,
          502,
        );
      }
    }

    if (lab.voiceProvider === "elevenlabs") {
      if (!env.elevenLabsApiKey()) return fail("ELEVENLABS_API_KEY manquant.", 503);
      const openai = await createElevenLabsRealtimeSession({
        job: brief,
        persona,
        voice: lab.voiceId || env.elevenLabsVoiceId() || "",
      });
      return Response.json({
        engine: "openai",
        persona,
        voice: openai.voice,
        resumed: false,
        openai,
        avatar: avatar && { sessionToken: avatar.sessionToken, sandbox: avatar.sandbox },
        tavusEcho,
        notice: null,
      });
    }

    if (lab.voiceProvider === "openai" || lab.engine === "openai_tavus_echo") {
      if (!env.openaiApiKey()) return fail("OPENAI_API_KEY manquant.", 503);
      const openai = await createOpenAiRealtimeSession({
        job: brief,
        persona,
        voice: lab.voiceId || "coral",
      });
      return Response.json({
        engine: "openai",
        persona,
        voice: openai.voice,
        resumed: false,
        openai,
        avatar: avatar && { sessionToken: avatar.sessionToken, sandbox: avatar.sandbox },
        tavusEcho,
        notice: null,
      });
    }

    if (lab.voiceProvider === "gemini") {
      if (!env.geminiApiKey()) return fail("GEMINI_API_KEY manquant.", 503);
      const live = await createLiveToken({
        job: brief,
        persona,
        voice: lab.voiceId || env.geminiVoice(),
      });
      return Response.json({
        engine: "gemini",
        persona,
        voice: lab.voiceId || env.geminiVoice(),
        resumed: false,
        gemini: { token: live.token, model: live.model, config: live.config },
        avatar: avatar && { sessionToken: avatar.sessionToken, sandbox: avatar.sandbox },
        notice: null,
      });
    }

    return fail(`Stack Lab non supportée: ${lab.engine}`, 400);
  } catch (err) {
    console.error("[lab/live] failed", err);
    return handleError(err);
  }
}
