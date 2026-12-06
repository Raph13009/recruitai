import { emptyMemory, type CandidateMemory } from "@/lib/interview/memory";
import { EMPTY_PROGRESS, type InterviewProgress } from "@/lib/interview/progress";

/** In-process only — cleared when the Node process restarts. Nothing hits the DB. */
const memories = new Map<string, CandidateMemory>();
const progresses = new Map<string, InterviewProgress>();

export function labMemoryGet(key = "default"): CandidateMemory {
  let m = memories.get(key);
  if (!m) {
    m = emptyMemory();
    memories.set(key, m);
  }
  return m;
}

export function labMemorySet(memory: CandidateMemory, key = "default") {
  memories.set(key, memory);
}

export function labProgressGet(key = "default"): InterviewProgress {
  return progresses.get(key) ?? EMPTY_PROGRESS;
}

export function labProgressSet(progress: InterviewProgress, key = "default") {
  progresses.set(key, progress);
}

export function labMemoryReset(key = "default") {
  memories.delete(key);
  progresses.delete(key);
}
