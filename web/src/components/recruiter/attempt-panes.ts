import type { InterviewRecording, RecordingConsent, Report, TranscriptTurn } from "@/lib/db/types";
import { isStaleAnalysis, type InterviewAnalysis } from "@/lib/interview/analysis";
import type { InterviewReport } from "@/lib/interview/report";
import { daysLeft, isPlayable, replayState, type ReplayState } from "@/lib/recording/moments";

export type AttemptReplay = {
  state: ReplayState;
  /** Videos that can be played, in the order of the call. */
  videos: InterviewRecording[];
  /** True when a part is missing or stops early. */
  incomplete: boolean;
  /** True while a part still has files. */
  deletable: boolean;
  /** Days before the first deletion. */
  daysLeft: number;
};

export type AttemptPane = {
  attempt: number;
  report: InterviewReport | null;
  /** When the report was created, so when the attempt ended. */
  endedAt: string | null;
  /** Null when it is missing or belongs to turns that were replaced. */
  analysis: InterviewAnalysis | null;
  transcript: TranscriptTurn[];
  replay: AttemptReplay;
};

function attemptReplay(consent: RecordingConsent | null, recordings: InterviewRecording[], now: Date): AttemptReplay {
  const videos = recordings.filter((r) => isPlayable(r, now)).sort((a, b) => a.part - b.part);
  return {
    state: replayState(consent, recordings, now),
    videos,
    incomplete: recordings.some((r) => r.incomplete || r.status !== "ready"),
    deletable: recordings.some((r) => r.status !== "deleted" && r.status !== "failed"),
    daysLeft: Math.min(...videos.map((r) => daysLeft(r.expires_at, now)), Number.MAX_SAFE_INTEGER),
  };
}

/** Groups everything about each attempt for the session detail switcher. */
export function buildAttemptPanes(input: {
  maxAttempts: number;
  attemptsUsed: number;
  reports: Report[];
  transcriptsByAttempt: Map<number, TranscriptTurn[]>;
  recordings: InterviewRecording[];
  consents: RecordingConsent[];
  now?: Date;
}): AttemptPane[] {
  const { reports, transcriptsByAttempt, recordings, consents, now = new Date() } = input;
  const count = Math.max(input.maxAttempts, reports.length, input.attemptsUsed, 1);
  const byAttempt = new Map(reports.map((r) => [r.attempt_number ?? 1, r]));
  return Array.from({ length: count }, (_, i) => {
    const attempt = i + 1;
    const report = byAttempt.get(attempt) ?? null;
    const transcript = transcriptsByAttempt.get(attempt) ?? [];
    const analysis = report?.analysis ?? null;
    return {
      attempt,
      report: report?.content ?? null,
      endedAt: report?.created_at ?? null,
      analysis: analysis && !isStaleAnalysis(analysis, transcript) ? analysis : null,
      transcript,
      replay: attemptReplay(
        consents.find((c) => c.attempt_number === attempt) ?? null,
        recordings.filter((r) => r.attempt_number === attempt),
        now,
      ),
    };
  });
}
