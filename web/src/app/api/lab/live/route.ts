import { cookies } from "next/headers";
import { z } from "zod";
import { fail, handleError, readJson, recruiterOr401 } from "@/lib/api";
import { canManageAgency } from "@/lib/auth/permissions";
import { env } from "@/lib/env";
import { labJobBriefForPreference, labPersona } from "@/lib/lab/config";
import { labMemoryReset } from "@/lib/lab/memory-store";
import { findLabPipecatVoice } from "@/lib/pipecat/voices";
import {
  createPipecatSessionInfo,
  pipecatModeFromEngine,
} from "@/lib/pipecat/session";
import { defaultLabTavusFaceId, isLabTavusFaceId } from "@/lib/tavus/faces-shared";
import { LAB_COOKIE, parseLabPreference } from "@/lib/tavus/lab";
import { isTavusQuotaError } from "@/lib/tavus/client";
import { createTavusInterviewSession } from "@/lib/tavus/session";

const bodySchema = z.object({ video: z.boolean().optional() });

/**
 * Ephemeral Lab live mint — Pipecat audio, or Tavus Full (Audrey / Thomas).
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
  const job = labJobBriefForPreference(lab);

  if (lab.avatarProvider === "tavus") {
    if (!env.tavusExperimental() || !env.tavusApiKey()) {
      return fail("Tavus non configuré (TAVUS_API_KEY / TAVUS_EXPERIMENTAL).", 503);
    }
    const faceId = isLabTavusFaceId(lab.faceId) ? lab.faceId! : defaultLabTavusFaceId();
    try {
      const tavus = await createTavusInterviewSession({
        mode: "full",
        job,
        persona,
        faceId,
        faceCatalog: "lab",
        recorded: false,
      });
      return Response.json({
        engine: "tavus_full",
        persona,
        resumed: false,
        tavus,
        notice: "Tavus Full · Audrey / Thomas · minutes facturées hors test_mode.",
      });
    } catch (err) {
      console.error("[lab/live] tavus failed", err);
      if (isTavusQuotaError(err)) {
        return fail(
          "Minutes Tavus épuisées. Rechargez sur platform.tavus.io (Billing), puis réessayez.",
          402,
        );
      }
      return handleError(err);
    }
  }

  const mode = pipecatModeFromEngine(lab.engine);
  if (!mode) return fail("Stack Lab non supportée.", 400);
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
