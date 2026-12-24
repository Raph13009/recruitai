import "server-only";
import { getJob, getReport, getSession, getTranscript } from "@/lib/db";
import { listConversations, updateReport } from "@/lib/db/replay";
import type { InterviewSession, Job, Report, TranscriptTurn } from "@/lib/db/types";
import { generateGeminiJson } from "@/lib/gemini/generate";
import {
  ANALYSIS_RESPONSE_SCHEMA, ANALYSIS_WITH_CV_SCHEMA, buildAnalysisPrompt, silentAnalysis, validateAnalysis,
  type InterviewAnalysis,
} from "@/lib/interview/analysis";
import { enrichMemoryFromTranscript } from "@/lib/interview/extract-facts";
import { isIncompleteInterview } from "@/lib/interview/incomplete";
import { cvOfInterview } from "@/lib/interview/interview-cv";
import { keyPointsFor } from "@/lib/interview/key-points";
import { emptyMemory } from "@/lib/interview/memory";
import { buildReport, type InterviewReport } from "@/lib/interview/report";
import { toJobBrief, type JobBrief } from "@/lib/job";

/** The job sheet as the report kept it: the job can change after the interview. */
const jobOfInterview = (job: Job, { job: kept }: InterviewReport): JobBrief =>
  toJobBrief({
    ...job.facts, agency: kept.agency, job_title: kept.title, location: kept.location, start_date_rule: kept.start_date,
    working_hours: kept.working_hours, salary_gross_hourly_eur: kept.salary_gross_hourly_eur,
  });

/** The factual report, read again from the exact transcript. What is not in the transcript does not change. */
async function rebuiltReport(
  session: InterviewSession, job: JobBrief, report: Report, turns: TranscriptTurn[],
): Promise<InterviewReport> {
  const { content } = report;
  const { memory, fromTranscript } = await enrichMemoryFromTranscript(emptyMemory(), turns, job.working_hours);
  if (!fromTranscript) return { ...content, transcript_turns: turns.length };
  return buildReport({
    sessionId: session.id, candidateLabel: session.candidate_label, isSynthetic: session.is_synthetic,
    mode: content.mode, engine: content.engine, endReason: content.end_reason,
    durationSeconds: content.duration_seconds,
    job, memory, transcriptTurns: turns.length, fromTranscript,
  });
}

/**
 * Analyzes one finished attempt and saves the result. Throws when the model fails.
 * Too little was said in an "incomplete" attempt: nothing is sent to the model and nothing is saved.
 */
export async function analyzeAttempt(
  agencyId: string, sessionId: string, attempt: number,
): Promise<InterviewAnalysis | "incomplete" | null> {
  const session = await getSession(agencyId, sessionId);
  if (!session) return null;
  const [job, report, turns] = await Promise.all([
    getJob(agencyId, session.job_id), getReport(sessionId, attempt), getTranscript(sessionId, attempt),
  ]);
  if (!job || !report) return null;
  if (isIncompleteInterview(report.content, turns)) return "incomplete";

  const brief = jobOfInterview(job, report.content);
  if (turns.some((t) => t.started_at)) {
    await updateReport(report.id, agencyId, { content: await rebuiltReport(session, brief, report, turns) });
  }

  const keyPoints = keyPointsFor(job.facts);
  let analysis = silentAnalysis(keyPoints);
  if (turns.some((t) => t.role === "candidate" && t.text.trim())) {
    const cv = await cvOfInterview(session, report, turns);
    const answer = await generateGeminiJson({
      instruction: buildAnalysisPrompt(brief, keyPoints, turns, cv),
      schema: cv ? ANALYSIS_WITH_CV_SCHEMA : ANALYSIS_RESPONSE_SCHEMA,
      temperature: 0,
    });
    analysis = validateAnalysis(JSON.parse(answer), keyPoints, turns, cv);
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
