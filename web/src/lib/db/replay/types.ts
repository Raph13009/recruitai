import type {
  InterviewRecording, InterviewReview, RecordingConsent, RecordingStatus, TavusConversationLink, TranscriptTurn,
} from "@/lib/db/types";
import type { InterviewAnalysis } from "@/lib/interview/analysis";
import type { CriterionKey, HumanLevel } from "@/lib/interview/criteria";
import type { InterviewReport } from "@/lib/interview/report";

export type RecordingFilter = { sessionId: string } | { jobId: string } | { statuses: RecordingStatus[] };

/** The attempt that a recruiter reviews. */
export type ReviewedAttempt = Pick<InterviewReview, "session_id" | "agency_id" | "attempt_number"> & { updated_by: string };

/** Data of the interview replay. Every method throws on a database error. */
export interface ReplayStore {
  /** Replaces an earlier choice for the same attempt. */
  saveConsent(input: RecordingConsent): Promise<void>;
  listConsents(sessionId: string): Promise<RecordingConsent[]>;

  createRecording(input: InterviewRecording): Promise<InterviewRecording>;
  getRecording(id: string): Promise<InterviewRecording | null>;
  /** Ordered by attempt, part, then creation. */
  listRecordings(filter: RecordingFilter): Promise<InterviewRecording[]>;
  /** Returns null, and changes nothing, when the current status is not in `onlyIf`. */
  updateRecording(
    id: string, patch: Partial<InterviewRecording>, onlyIf: RecordingStatus[],
  ): Promise<InterviewRecording | null>;
  /** The given ids whose files must be kept. */
  liveRecordingIds(ids: string[]): Promise<Set<string>>;

  linkConversation(input: Omit<TavusConversationLink, "transcript_received_at">): Promise<void>;
  getConversation(conversationId: string): Promise<TavusConversationLink | null>;
  listConversations(sessionId: string, attempt: number): Promise<TavusConversationLink[]>;
  markTranscriptReceived(conversationId: string): Promise<void>;

  /** Swaps every turn of one attempt in a single transaction. */
  replaceAttemptTurns(sessionId: string, agencyId: string, attempt: number, turns: TranscriptTurn[]): Promise<void>;
  updateReport(
    reportId: string, agencyId: string, patch: { content?: InterviewReport; analysis?: InterviewAnalysis },
  ): Promise<void>;

  listReviews(sessionId: string): Promise<InterviewReview[]>;
  /** Changes one level and leaves the others. Null = back to the level of the AI. */
  setReviewLevel(attempt: ReviewedAttempt, criterion: CriterionKey, level: HumanLevel | null): Promise<void>;
  /** Returns the new version, or null, and changes nothing, when `loadedVersion` is no longer the saved one. */
  saveNotes(attempt: ReviewedAttempt, notes: string, loadedVersion: number): Promise<number | null>;
}
