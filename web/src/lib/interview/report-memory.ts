import "server-only";
import { durationSeconds } from "@/lib/db/helpers";
import type { EndReason, InterviewSession, Report, TranscriptTurn } from "@/lib/db/types";
import { enrichMemoryFromTranscript } from "@/lib/interview/extract-facts";
import { emptyMemory, type CandidateMemory } from "@/lib/interview/memory";
import { buildReport, reportDeclaredEmpty, type InterviewReport } from "@/lib/interview/report";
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

/**
 * Fills the empty report of one attempt from its transcript, or returns null when there is nothing to change.
 * The session only describes its latest attempt, so everything else comes from the report itself.
 */
export async function fillEmptyReport(
  session: InterviewSession, job: JobBrief, report: Report, turns: Pick<TranscriptTurn, "role" | "text">[],
): Promise<{ content: InterviewReport; sessionMemory: CandidateMemory | null } | null> {
  const { content } = report;
  if (!reportDeclaredEmpty(content) || !turns.some((t) => t.role === "candidate" && t.text.trim())) return null;
  const isCurrent = session.status === "completed" && report.attempt_number === session.attempts_used;
  const { memory, fromTranscript } = await enrichMemoryFromTranscript(
    isCurrent ? session.memory : emptyMemory(), turns, job.working_hours,
  );
  if (!fromTranscript) return null;
  const filled = buildReport({
    sessionId: session.id, candidateLabel: session.candidate_label, isSynthetic: session.is_synthetic,
    mode: content.mode, engine: content.engine, endReason: content.end_reason, durationSeconds: content.duration_seconds,
    job, memory, transcriptTurns: turns.length, fromTranscript,
  });
  return reportDeclaredEmpty(filled) ? null : { content: filled, sessionMemory: isCurrent ? memory : null };
}
