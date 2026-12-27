import "server-only";
import { addressNote, type CandidateIdentity } from "@/lib/interview/greeting";
import { keyPointsNote } from "@/lib/interview/key-points";
import { buildSystemInstruction, DEFAULT_PERSONA } from "@/lib/interview/prompt";
import type { JobBrief } from "@/lib/job";
import { forInterviewer, missingInfoNote } from "@/lib/job-sheet";
import { assemblePromptPack } from "@/lib/prompt-packs/assemble";
import { jobPack } from "@/lib/prompt-packs/registry";

/**
 * Resolves the interviewer system prompt for a live session, whatever the engine.
 * Prefer assembled prompt packs (Fideliance Comptable, jobs created by an agency); fall back to built-in template.
 * The notes come last: they win over the text of the pack.
 */
export function resolveSystemInstruction(
  job: JobBrief,
  persona: string = DEFAULT_PERSONA,
  voice?: string,
  candidate?: CandidateIdentity | null,
): string {
  const known = forInterviewer(job);
  return basePrompt(known, persona, voice, candidate) + keyPointsNote(known) + missingInfoNote(known) + addressNote(candidate);
}

function basePrompt(job: JobBrief, persona: string, voice?: string, candidate?: CandidateIdentity | null): string {
  const pack = jobPack(job);
  if (pack) {
    try {
      const packed = assemblePromptPack(pack, persona, job.prompt_overrides, candidate);
      if (packed) return packed.text;
    } catch (err) {
      console.error("[prompt-pack] assemble failed, falling back to built-in prompt", err);
    }
  }
  return buildSystemInstruction(job, persona, voice, candidate);
}
