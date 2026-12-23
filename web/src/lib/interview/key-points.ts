import type { JobFacts } from "@/lib/job";
import { getPromptPack } from "@/lib/prompt-packs/registry";

export const DEFAULT_KEY_POINTS = ["Prétentions salariales", "Disponibilité", "Expérience"];

/** Subjects that the analysis looks for: the job's own list, its catalog pack's list, or the defaults. */
export function keyPointsFor(facts: JobFacts): string[] {
  if (facts.key_points?.length) return facts.key_points;
  if (facts.job_origin === "brief_import") return DEFAULT_KEY_POINTS;
  return getPromptPack(facts.prompt_pack_id ?? facts.scenario_id)?.keyPoints ?? DEFAULT_KEY_POINTS;
}
