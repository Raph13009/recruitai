import { headers } from "next/headers";
import { z } from "zod";
import { fail, readJson, recruiterOr401 } from "@/lib/api";
import { canManageAgency } from "@/lib/auth/permissions";
import { env } from "@/lib/env";
import { labJobBriefForPreference, labPersona } from "@/lib/lab/config";
import { findLabPipecatVoice, normalizeLabSttProvider } from "@/lib/pipecat/voices";
import { defaultLabTavusFaceId, isLabTavusFaceId } from "@/lib/tavus/faces-shared";
import {
  engineFromPromptMode,
  LAB_COOKIE,
  type LabPreference,
  type LabPromptMode,
} from "@/lib/tavus/lab";

const bodySchema = z.object({
  promptMode: z.enum(["reference", "recruitai-v1"]).optional(),
  sttProvider: z.enum(["openai", "deepgram"]).optional(),
  voiceProvider: z.enum(["openai", "elevenlabs"]).optional(),
  voiceId: z.string().nullable().optional(),
  avatarProvider: z.enum(["none", "tavus"]).optional(),
  avatarId: z.string().nullable().optional(),
  faceId: z.string().nullable().optional(),
});

function originOf(h: Headers): string {
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const protocol =
    h.get("x-forwarded-proto") ?? (host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https");
  return `${protocol}://${host}`;
}

/**
 * Owner lab: cookie + link to ephemeral `/recruiter/lab/run`.
 * Pipecat audio, or Tavus Full (Audrey / Thomas).
 */
export async function POST(req: Request) {
  const auth = await recruiterOr401();
  if ("error" in auth) return auth.error;
  if (!canManageAgency(auth.recruiter.role)) return fail("Accès refusé.", 403);

  const parsed = await readJson(req, bodySchema);
  if ("error" in parsed) return parsed.error;

  const avatarProvider = parsed.data.avatarProvider === "tavus" ? "tavus" : "none";
  const promptMode = (parsed.data.promptMode ?? "recruitai-v1") as LabPromptMode;
  const engine = engineFromPromptMode(promptMode);

  if (avatarProvider === "tavus") {
    if (!env.tavusExperimental() || !env.tavusApiKey()) {
      return fail("Tavus non configuré (TAVUS_API_KEY / TAVUS_EXPERIMENTAL).", 503);
    }
    const faceId =
      typeof parsed.data.faceId === "string" && isLabTavusFaceId(parsed.data.faceId)
        ? parsed.data.faceId
        : defaultLabTavusFaceId();
    const voice = findLabPipecatVoice(parsed.data.voiceId);
    const pref: LabPreference = {
      engine,
      sttProvider: normalizeLabSttProvider(parsed.data.sttProvider),
      voiceProvider: voice.ttsProvider,
      voiceId: voice.id,
      avatarProvider: "tavus",
      avatarId: null,
      faceId,
      at: new Date().toISOString(),
    };
    return respond(pref, await headers());
  }

  if (!env.pipecatReady()) {
    return fail("Pipecat Lab désactivé (PIPECAT_READY). Lance `cd bot && uv run bot.py`.", 503);
  }

  const voiceProvider = parsed.data.voiceProvider ?? "openai";
  const voice = findLabPipecatVoice(parsed.data.voiceId);
  if (voice.ttsProvider !== voiceProvider) {
    return fail("Voix / fournisseur TTS incohérents.", 400);
  }
  if (voice.ttsProvider === "openai" && !env.openaiApiKey()) {
    return fail("OPENAI_API_KEY manquant.", 503);
  }
  if (voice.ttsProvider === "elevenlabs" && !env.elevenLabsApiKey()) {
    return fail("ELEVENLABS_API_KEY manquant.", 503);
  }

  const sttProvider = normalizeLabSttProvider(parsed.data.sttProvider);
  if (sttProvider === "deepgram" && !env.pipecatDeepgram()) {
    return fail("Deepgram STT désactivé (PIPECAT_DEEPGRAM / DEEPGRAM_API_KEY côté web).", 503);
  }
  if (sttProvider === "openai" && !env.openaiApiKey()) {
    return fail("OPENAI_API_KEY manquant pour STT OpenAI.", 503);
  }

  const pref: LabPreference = {
    engine,
    sttProvider,
    voiceProvider: voice.ttsProvider,
    voiceId: voice.id,
    avatarProvider: "none",
    avatarId: null,
    faceId: null,
    at: new Date().toISOString(),
  };
  return respond(pref, await headers());
}

function respond(pref: LabPreference, h: Headers) {
  const persona = labPersona(pref);
  const job = labJobBriefForPreference(pref);
  const link = `${originOf(h)}/recruiter/lab/run`;
  const value = encodeURIComponent(JSON.stringify(pref));
  const secure = env.isProduction() ? "; Secure" : "";

  return new Response(
    JSON.stringify({
      ok: true,
      link,
      jobTitle: job.job_title,
      persona,
      preference: pref,
    }),
    {
      status: 200,
      headers: {
        "Content-Type": "application/json",
        "Set-Cookie": `${LAB_COOKIE}=${value}; Path=/; Max-Age=${7 * 24 * 3600}; SameSite=Lax${secure}`,
      },
    },
  );
}
