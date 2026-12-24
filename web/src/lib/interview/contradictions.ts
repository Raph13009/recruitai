import type { CheckItem, InterviewAnalysis } from "@/lib/interview/analysis";

/** `cv_quotes` is there when the second source is the CV, and not another statement of the candidate. */
export type Contradiction = Pick<CheckItem, "statement" | "evidence" | "cv_quotes">;

export const SAID_IN_INTERVIEW = "Dit en entretien";
export const WRITTEN_IN_CV = "Écrit dans le CV";

/** Every contradiction, whichever part of the analysis found it. */
export function contradictionsOf(analysis: InterviewAnalysis): Contradiction[] {
  const found: Contradiction[] = analysis.to_check.filter((c) => c.kind === "contradiction");
  for (const question of analysis.hard_questions ?? []) {
    if (question.answer !== "contradiction") continue;
    const alreadyThere = found.some(({ evidence, cv_quotes }) => {
      if (cv_quotes) return false;
      const turns = new Set(evidence.map((e) => e.turn_id));
      return question.evidence.filter((e) => turns.has(e.turn_id)).length >= 2;
    });
    if (!alreadyThere) found.push({ statement: question.statement, evidence: question.evidence });
  }
  return found;
}
