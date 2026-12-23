import "server-only";
import { getJob, getReport, getSession, getTranscript } from "@/lib/db";
import { listConversations, updateReport } from "@/lib/db/replay";
import type { InterviewSession, Job, Report, TranscriptTurn } from "@/lib/db/types";
import { generateGeminiJson } from "@/lib/gemini/generate";
import {
  ANALYSIS_RESPONSE_SCHEMA, buildAnalysisPrompt, silentAnalysis, validateAnalysis, type InterviewAnalysis,
} from "@/lib/interview/analysis";
import { enrichMemoryFromTranscript } from "@/lib/interview/extract-facts";
import { keyPointsFor } from "@/lib/interview/key-points";
import { emptyMemory } from "@/lib/interview/memory";
import { buildReport, type InterviewReport } from "@/lib/interview/report";
import { toJobBrief } from "@/lib/job";

/** The factual report, read again from the exact transcript. What is not in the transcript does not change. */
async function rebuiltReport(
  session: InterviewSession, job: Job, report: Report, turns: TranscriptTurn[],
): Promise<InterviewReport> {
  const { content } = report;
  const { memory, fromTranscript } = await enrichMemoryFromTranscript(emptyMemory(), turns, job.facts.working_hours);
  if (!fromTranscript) return { ...content, transcript_turns: turns.length };
  return buildReport({
    sessionId: session.id, candidateLabel: session.candidate_label, isSynthetic: session.is_synthetic,
    mode: content.mode, engine: content.engine, endReason: content.end_reason,
    durationSeconds: content.duration_seconds,
    // "Next Monday" was resolved on the day of the interview.
    job: toJobBrief({ ...job.facts, start_date_rule: content.job.start_date }),
    memory, transcriptTurns: turns.length, fromTranscript,
  });
}

/** Analyzes one finished attempt and saves the result. Throws when the model fails. */
export async function analyzeAttempt(
  agencyId: string, sessionId: string, attempt: number,
): Promise<InterviewAnalysis | null> {
  const session = await getSession(agencyId, sessionId);
  if (!session) return null;
  const [job, report, turns] = await Promise.all([
    getJob(agencyId, session.job_id), getReport(sessionId, attempt), getTranscript(sessionId, attempt),
  ]);
  if (!job || !report) return null;

  if (turns.some((t) => t.started_at)) {
    await updateReport(report.id, agencyId, { content: await rebuiltReport(session, job, report, turns) });
  }

  const keyPoints = keyPointsFor(job.facts);
  let analysis = silentAnalysis(keyPoints);
  if (turns.some((t) => t.role === "candidate" && t.text.trim())) {
    const answer = await generateGeminiJson({
      instruction: buildAnalysisPrompt(toJobBrief(job.facts), keyPoints, turns),
      schema: ANALYSIS_RESPONSE_SCHEMA,
      temperature: 0,
    });
    analysis = validateAnalysis(JSON.parse(answer), keyPoints, turns);
  }
  await updateReport(report.id, agencyId, { analysis });
  return analysis;
}

/** Analyzes the attempt, unless it is still running or its exact transcript is still on its way. */
export async function analyzeWhenReady(agencyId: string, sessionId: string, attempt: number): Promise<void> {
  if (!(await getReport(sessionId, attempt))) return;
  const conversations = await listConversations(sessionId, attempt);
  if (conversations.some((c) => !c.transcript_received_at)) return;
  await analyzeAttempt(agencyId, sessionId, attempt);
}
