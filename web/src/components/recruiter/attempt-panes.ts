import type { Report, TranscriptTurn } from "@/lib/db/types";
import type { InterviewReport } from "@/lib/interview/report";

export type AttemptPane = {
  attempt: number;
  report: InterviewReport | null;
  transcript: TranscriptTurn[];
};

/** Groups reports + transcripts by attempt for the session detail switcher. */
export function buildAttemptPanes(
  maxAttempts: number,
  reports: Report[],
  transcriptsByAttempt: Map<number, TranscriptTurn[]>,
  attemptsUsed: number,
): AttemptPane[] {
  const count = Math.max(maxAttempts, reports.length, attemptsUsed, 1);
  const byAttempt = new Map(reports.map((r) => [r.attempt_number ?? 1, r]));
  return Array.from({ length: count }, (_, i) => {
    const attempt = i + 1;
    return {
      attempt,
      report: byAttempt.get(attempt)?.content ?? null,
      transcript: transcriptsByAttempt.get(attempt) ?? [],
    };
  });
}
