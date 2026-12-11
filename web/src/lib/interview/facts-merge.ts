import { applyFact, type CandidateMemory, type FactInput } from "@/lib/interview/memory";

/** True when live tools left almost nothing useful for the factual report. */
export function memoryNeedsTranscriptEnrichment(memory: CandidateMemory): boolean {
  return (
    !memory.name &&
    memory.experience_sector.length === 0 &&
    memory.experience_tasks.length === 0 &&
    !memory.availability &&
    !memory.shift_preference &&
    !memory.salary_expectation
  );
}

/** Apply extracted facts onto an existing memory (fills empty slots; appends list facts). */
export function mergeExtractedFacts(
  memory: CandidateMemory,
  inputs: FactInput[],
  workingHours: string[],
): CandidateMemory {
  let next = memory;
  for (const input of inputs) {
    if (input.field === "name" && next.name) continue;
    if (input.field === "availability" && next.availability) continue;
    if (input.field === "shift_preference" && next.shift_preference) continue;
    if (input.field === "salary_expectation" && next.salary_expectation) continue;
    next = applyFact(next, input, workingHours);
  }
  return next;
}
