import "server-only";
import { buildSystemInstruction, DEFAULT_PERSONA } from "@/lib/interview/prompt";
import type { JobBrief } from "@/lib/job";
import { assemblePromptPack } from "@/lib/prompt-packs/assemble";

/**
 * Resolves the interviewer system prompt for a live session.
 * Prefer assembled prompt packs (Fideliance Comptable, …); fall back to built-in template.
 */
export function resolveSystemInstruction(
  job: JobBrief,
  persona: string = DEFAULT_PERSONA,
  voice?: string,
): string {
  const packId = job.prompt_pack_id ?? job.scenario_id;
  if (packId) {
    try {
      const packed = assemblePromptPack(packId, persona, job.prompt_overrides);
      if (packed) return packed.text;
    } catch (err) {
      console.error("[prompt-pack] assemble failed, falling back to built-in prompt", err);
    }
  }
  return buildSystemInstruction(job, persona, voice);
}
