import { cookies } from "next/headers";
import { z } from "zod";
import { fail, handleError, readJson, recruiterOr401 } from "@/lib/api";
import { canManageAgency } from "@/lib/auth/permissions";
import { env } from "@/lib/env";
import { labPersona } from "@/lib/lab/config";
import { labMemoryReset } from "@/lib/lab/memory-store";
import { findLabPipecatVoice } from "@/lib/pipecat/voices";
import {
  createPipecatSessionInfo,
  pipecatModeFromEngine,
} from "@/lib/pipecat/session";
import { LAB_COOKIE, parseLabPreference } from "@/lib/tavus/lab";

const bodySchema = z.object({ video: z.boolean().optional() });

/**
 * Ephemeral Lab live mint — Pipecat only, audio only, no DB session.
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
  const persona = labPersona(lab);
  const mode = pipecatModeFromEngine(lab.engine);
  if (!mode) return fail("Stack Lab non supportée (Pipecat uniquement).", 400);
  if (!env.pipecatReady()) return fail("Pipecat Lab désactivé (PIPECAT_READY).", 503);

  const voice = findLabPipecatVoice(lab.voiceId);
  const sttProvider = lab.sttProvider ?? "openai";
  if (sttProvider === "deepgram" && !env.pipecatDeepgram()) {
    return fail("Deepgram STT désactivé (PIPECAT_DEEPGRAM).", 503);
  }
  if ((sttProvider === "openai" || voice.ttsProvider === "openai") && !env.openaiApiKey()) {
    return fail("OPENAI_API_KEY manquant.", 503);
  }
  if (voice.ttsProvider === "elevenlabs" && !env.elevenLabsApiKey()) {
    return fail("ELEVENLABS_API_KEY manquant.", 503);
  }

  try {
    return Response.json({
      engine: "pipecat",
      persona,
      resumed: false,
      pipecat: createPipecatSessionInfo({
        mode,
        sttProvider,
        ttsProvider: voice.ttsProvider,
        voiceId: voice.id,
      }),
      notice: "Audio seul · orchestration Pipecat. Bot local : `cd bot && uv run bot.py`.",
    });
  } catch (err) {
    console.error("[lab/live] failed", err);
    return handleError(err);
  }
}
