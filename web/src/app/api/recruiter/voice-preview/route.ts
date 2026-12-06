import { z } from "zod";
import { fail, handleError, readJson, recruiterOr401 } from "@/lib/api";
import { canManageAgency } from "@/lib/auth/permissions";
import { env } from "@/lib/env";
import { synthesizeVoicePreview } from "@/lib/gemini/voice-preview";
import { isOpenAiVoice } from "@/lib/interview/openai-voices";
import { synthesizeOpenAiVoicePreview } from "@/lib/openai/voice-preview";

const bodySchema = z.object({
  voice: z.string().regex(/^[A-Za-z]{2,40}$/),
  persona_name: z
    .string()
    .max(30)
    .optional()
    .transform((value) => value?.trim() || undefined),
});

/** Short spoken sample of the selected interviewer voice (Gemini or OpenAI). */
export async function POST(req: Request) {
  const auth = await recruiterOr401();
  if ("error" in auth) return auth.error;
  if (!canManageAgency(auth.recruiter.role)) return fail("Accès refusé.", 403);

  const parsed = await readJson(req, bodySchema);
  if ("error" in parsed) return parsed.error;

  const voice = parsed.data.voice;
  const persona = parsed.data.persona_name ?? "Camille";
  const useOpenAi = env.interviewVoiceProvider() === "openai" || isOpenAiVoice(voice);

  try {
    if (useOpenAi) {
      if (!env.openaiApiKey()) return fail("OpenAI n’est pas configuré.", 503);
      const sample = await synthesizeOpenAiVoicePreview(voice, persona);
      return Response.json(sample);
    }
    if (!env.geminiApiKey()) return fail("Gemini n’est pas configuré.", 503);
    const sample = await synthesizeVoicePreview(voice, persona);
    return Response.json(sample);
  } catch (err) {
    return handleError(err);
  }
}
