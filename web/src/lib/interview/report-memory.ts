import "server-only";
import { durationSeconds } from "@/lib/db/helpers";
import type { EndReason, InterviewSession, TranscriptTurn } from "@/lib/db/types";
import { enrichMemoryFromTranscript } from "@/lib/interview/extract-facts";
import type { CandidateMemory } from "@/lib/interview/memory";
import { buildReport, type InterviewReport } from "@/lib/interview/report";
import type { JobBrief } from "@/lib/job";

/** Fills sparse tool memory from the transcript, then builds the factual report. */
export async function buildReportWithTranscriptEnrichment(input: {
  session: InterviewSession;
  job: JobBrief;
  turns: Pick<TranscriptTurn, "role" | "text">[];
  endReason: EndReason;
  transcriptTurns?: number;
}): Promise<{ content: InterviewReport; memory: CandidateMemory; fromTranscript: boolean }> {
  const { memory, fromTranscript } = await enrichMemoryFromTranscript(
    input.session.memory,
    input.turns,
    input.job.working_hours,
  );
  const content = buildReport({
    sessionId: input.session.id,
    candidateLabel: input.session.candidate_label,
    isSynthetic: input.session.is_synthetic,
    mode: input.session.mode,
    engine: input.session.engine,
    endReason: input.endReason,
    durationSeconds: durationSeconds(input.session),
    job: input.job,
    memory,
    transcriptTurns: input.transcriptTurns ?? input.turns.length,
    fromTranscript,
  });
  return { content, memory, fromTranscript };
}
