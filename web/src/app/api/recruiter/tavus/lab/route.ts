import { z } from "zod";
import { fail, readJson, recruiterOr401 } from "@/lib/api";
import { canManageAgency } from "@/lib/auth/permissions";
import { env } from "@/lib/env";
import { findLabPipecatVoice, normalizeLabSttProvider } from "@/lib/pipecat/voices";
import { defaultLabTavusFaceId, isLabTavusFaceId } from "@/lib/tavus/faces-shared";
import {
  engineFromPromptMode,
  LAB_COOKIE,
  LAB_ENGINES,
  parseLabPreference,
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

export async function GET(req: Request) {
  const auth = await recruiterOr401();
  if ("error" in auth) return auth.error;
  if (!canManageAgency(auth.recruiter.role)) return fail("Accès refusé.", 403);

  const cookie = req.headers.get("cookie") ?? "";
  const match = cookie.match(new RegExp(`(?:^|;\\s*)${LAB_COOKIE}=([^;]+)`));
  const pref = parseLabPreference(match ? decodeURIComponent(match[1]) : null);
  return Response.json({
    enabled: true,
    pipecat: env.pipecatReady(),
    openai: Boolean(env.openaiApiKey()),
    elevenlabs: Boolean(env.elevenLabsApiKey()),
    deepgram: env.pipecatDeepgram(),
    tavus: Boolean(env.tavusExperimental() && env.tavusApiKey()),
    engines: LAB_ENGINES,
    preference: pref,
  });
}

export async function POST(req: Request) {
  const auth = await recruiterOr401();
  if ("error" in auth) return auth.error;
  if (!canManageAgency(auth.recruiter.role)) return fail("Accès refusé.", 403);

  const parsed = await readJson(req, bodySchema);
  if ("error" in parsed) return parsed.error;

  const avatarProvider = parsed.data.avatarProvider === "tavus" ? "tavus" : "none";
  const promptMode = (parsed.data.promptMode ?? "recruitai-v1") as LabPromptMode;
  const voice = findLabPipecatVoice(parsed.data.voiceId);
  const sttProvider = normalizeLabSttProvider(parsed.data.sttProvider);

  if (avatarProvider === "tavus") {
    if (!env.tavusExperimental() || !env.tavusApiKey()) {
      return fail("Tavus non configuré.", 503);
    }
  } else if (!env.pipecatReady()) {
    return fail("Pipecat Lab désactivé (PIPECAT_READY).", 503);
  }

  const faceId =
    avatarProvider === "tavus"
      ? typeof parsed.data.faceId === "string" && isLabTavusFaceId(parsed.data.faceId)
        ? parsed.data.faceId
        : defaultLabTavusFaceId()
      : null;

  const pref: LabPreference = {
    engine: engineFromPromptMode(promptMode),
    sttProvider,
    voiceProvider: voice.ttsProvider,
    voiceId: voice.id,
    avatarProvider,
    avatarId: null,
    faceId,
    at: new Date().toISOString(),
  };
  const value = encodeURIComponent(JSON.stringify(pref));
  const secure = env.isProduction() ? "; Secure" : "";
  return new Response(JSON.stringify({ ok: true, preference: pref }), {
    status: 200,
    headers: {
      "Content-Type": "application/json",
      "Set-Cookie": `${LAB_COOKIE}=${value}; Path=/; Max-Age=${7 * 24 * 3600}; SameSite=Lax${secure}`,
    },
  });
}
