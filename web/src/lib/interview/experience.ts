import "server-only";
import type { CandidateSessionPayload, InterviewerSettings } from "@/lib/db/types";
import { env } from "@/lib/env";
import { resolveAgencyVisioRuntime } from "@/lib/interview/runtime";

/**
 * What the call will look like for the candidate:
 * - visio settings + Tavus ready → full-pipeline video (face from Réglages);
 * - otherwise audio realtime or scripted demo.
 */
export function plannedExperience(
  interviewer: InterviewerSettings,
): Omit<CandidateSessionPayload["experience"], "persona_name"> {
  const runtime = resolveAgencyVisioRuntime(interviewer);

  if (runtime.useTavusFull) {
    return { engine: "gemini", video: true, sandbox: false };
  }

  if (!env.geminiApiKey() && !env.openaiApiKey()) {
    return { engine: "demo", video: false, sandbox: false };
  }

  return { engine: "gemini", video: false, sandbox: false };
}
