import { z } from "zod";
import { fail, readJson, recruiterOr401 } from "@/lib/api";
import { canManageAgency } from "@/lib/auth/permissions";
import { env } from "@/lib/env";
import {
  deriveLabEngine,
  LAB_COOKIE,
  LAB_ENGINES,
  parseLabPreference,
  type LabAvatarProvider,
  type LabPreference,
  type LabVoiceProvider,
} from "@/lib/tavus/lab";

const bodySchema = z.object({
  voiceProvider: z.enum(["openai", "gemini", "elevenlabs", "tavus"]),
  voiceId: z.string().nullable().optional(),
  avatarProvider: z.enum(["liveavatar", "tavus", "none"]),
  avatarId: z.string().nullable().optional(),
  /** Legacy fields still accepted. */
  engine: z.string().optional(),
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
    enabled: !env.isProduction() || env.tavusAllowProduction() || env.tavusExperimental(),
    tavus: Boolean(env.tavusApiKey()) && env.tavusExperimental(),
    openai: Boolean(env.openaiApiKey()),
    gemini: Boolean(env.geminiApiKey()),
    elevenlabs: Boolean(env.elevenLabsApiKey()),
    liveavatar: Boolean(env.liveAvatarApiKey()),
    liveavatarSandbox: env.liveAvatarSandbox(),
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

  const voiceProvider = parsed.data.voiceProvider as LabVoiceProvider;
  const avatarProvider = parsed.data.avatarProvider as LabAvatarProvider;
  const avatarId = parsed.data.avatarId ?? parsed.data.faceId ?? null;
  const engine = deriveLabEngine({ voiceProvider, avatarProvider });

  if ((engine === "tavus_full" || engine === "openai_tavus_echo") && !env.tavusApiKey()) {
    return fail("TAVUS_API_KEY manquant pour ce choix.", 503);
  }
  if ((voiceProvider === "openai" || engine === "openai_tavus_echo") && !env.openaiApiKey()) {
    return fail("OPENAI_API_KEY manquant pour ce choix.", 503);
  }
  if (voiceProvider === "gemini" && !env.geminiApiKey()) {
    return fail("GEMINI_API_KEY manquant pour ce choix.", 503);
  }
  if (voiceProvider === "elevenlabs" && !env.elevenLabsApiKey()) {
    return fail("ELEVENLABS_API_KEY manquant pour ce choix.", 503);
  }

  const pref: LabPreference = {
    engine,
    voiceProvider,
    voiceId: parsed.data.voiceId ?? null,
    avatarProvider,
    avatarId,
    faceId: avatarProvider === "tavus" ? avatarId : null,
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
