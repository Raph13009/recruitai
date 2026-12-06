import { headers } from "next/headers";
import { z } from "zod";
import { fail, readJson, recruiterOr401 } from "@/lib/api";
import { canManageAgency } from "@/lib/auth/permissions";
import { env } from "@/lib/env";
import { labPersona } from "@/lib/lab/config";
import {
  deriveLabEngine,
  LAB_COOKIE,
  type LabAvatarProvider,
  type LabPreference,
  type LabVoiceProvider,
} from "@/lib/tavus/lab";

const bodySchema = z.object({
  voiceProvider: z.enum(["openai", "gemini", "elevenlabs", "tavus"]),
  voiceId: z.string().nullable().optional(),
  avatarProvider: z.enum(["liveavatar", "tavus", "none"]),
  avatarId: z.string().nullable().optional(),
});

function originOf(h: Headers): string {
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const protocol =
    h.get("x-forwarded-proto") ?? (host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https");
  return `${protocol}://${host}`;
}

/**
 * Owner lab: cookie only + link to ephemeral `/recruiter/lab/run`.
 * Creates no interview session, no candidate row, nothing persisted.
 */
export async function POST(req: Request) {
  const auth = await recruiterOr401();
  if ("error" in auth) return auth.error;
  if (!canManageAgency(auth.recruiter.role)) return fail("Accès refusé.", 403);

  const parsed = await readJson(req, bodySchema);
  if ("error" in parsed) return parsed.error;

  const voiceProvider = parsed.data.voiceProvider as LabVoiceProvider;
  const avatarProvider = parsed.data.avatarProvider as LabAvatarProvider;
  const avatarId = parsed.data.avatarId ?? null;
  const engine = deriveLabEngine({ voiceProvider, avatarProvider });

  if (
    (engine === "tavus_full" || engine === "openai_tavus_echo" || engine === "elevenlabs_tavus_echo") &&
    !env.tavusApiKey()
  ) {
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
  if (avatarProvider === "liveavatar" && !env.liveAvatarApiKey()) {
    return fail("LIVEAVATAR_API_KEY manquant pour ce choix.", 503);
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
  const persona = labPersona(pref);
  const link = `${originOf(await headers())}/recruiter/lab/run`;
  const value = encodeURIComponent(JSON.stringify(pref));
  const secure = env.isProduction() ? "; Secure" : "";

  return new Response(
    JSON.stringify({
      ok: true,
      link,
      jobTitle: "Employé polyvalent (test Lab)",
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
