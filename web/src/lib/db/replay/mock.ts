import "server-only";
import { mockDb, saveMockDb } from "@/lib/db/mock";
import type { RecordingFilter, ReplayStore, ReviewedAttempt } from "@/lib/db/replay/types";
import type { InterviewRecording, InterviewReview } from "@/lib/db/types";

const now = () => new Date().toISOString();
const clone = <T>(value: T): T => structuredClone(value);

const matches = (r: InterviewRecording, filter: RecordingFilter) => {
  if ("sessionId" in filter) return r.session_id === filter.sessionId;
  if ("jobId" in filter) return r.job_id === filter.jobId;
  return filter.statuses.includes(r.status);
};

const isOf = (r: InterviewReview, a: ReviewedAttempt) =>
  r.session_id === a.session_id && r.attempt_number === a.attempt_number;

/** The row to change, signed by the recruiter. */
function reviewRow(attempt: ReviewedAttempt): InterviewReview {
  const rows = mockDb().interview_reviews;
  let row = rows.find((r) => isOf(r, attempt));
  if (!row) rows.push((row = { ...attempt, criteria: {}, notes: "", notes_version: 0, updated_at: now() }));
  return Object.assign(row, { updated_by: attempt.updated_by, updated_at: now() });
}

export const mockReplay: ReplayStore = {
  async saveConsent(input) {
    const store = mockDb();
    store.recording_consents = store.recording_consents.filter(
      (c) => c.session_id !== input.session_id || c.attempt_number !== input.attempt_number,
    );
    store.recording_consents.push(clone(input));
    saveMockDb();
  },
  async listConsents(sessionId) {
    return clone(
      mockDb().recording_consents
        .filter((c) => c.session_id === sessionId)
        .sort((a, b) => a.attempt_number - b.attempt_number),
    );
  },

  async createRecording(input) {
    mockDb().recordings.push(clone(input));
    saveMockDb();
    return clone(input);
  },
  async getRecording(id) {
    return clone(mockDb().recordings.find((r) => r.id === id) ?? null);
  },
  async listRecordings(filter) {
    return clone(
      mockDb().recordings
        .filter((r) => matches(r, filter))
        .sort((a, b) =>
          a.attempt_number - b.attempt_number || a.part - b.part || a.created_at.localeCompare(b.created_at)),
    );
  },
  async updateRecording(id, patch, onlyIf) {
    const row = mockDb().recordings.find((r) => r.id === id);
    if (!row || !onlyIf.includes(row.status)) return null;
    Object.assign(row, patch);
    saveMockDb();
    return clone(row);
  },
  async liveRecordingIds(ids) {
    const wanted = new Set(ids);
    return new Set(
      mockDb().recordings
        .filter((r) => wanted.has(r.id) && r.status !== "deleting" && r.status !== "deleted")
        .map((r) => r.id),
    );
  },

  async linkConversation(input) {
    const store = mockDb();
    if (store.tavus_conversations.some((c) => c.conversation_id === input.conversation_id)) return;
    store.tavus_conversations.push({ ...input, transcript_received_at: null });
    saveMockDb();
  },
  async getConversation(conversationId) {
    return clone(mockDb().tavus_conversations.find((c) => c.conversation_id === conversationId) ?? null);
  },
  async listConversations(sessionId, attempt) {
    return clone(
      mockDb().tavus_conversations.filter((c) => c.session_id === sessionId && c.attempt_number === attempt),
    );
  },
  async markTranscriptReceived(conversationId) {
    const row = mockDb().tavus_conversations.find((c) => c.conversation_id === conversationId);
    if (row) row.transcript_received_at = now();
    saveMockDb();
  },

  async replaceAttemptTurns(sessionId, agencyId, attempt, turns) {
    const store = mockDb();
    store.transcripts = store.transcripts.filter(
      (t) => t.session_id !== sessionId || t.agency_id !== agencyId || (t.attempt_number ?? 1) !== attempt,
    );
    store.transcripts.push(...clone(turns));
    saveMockDb();
  },
  async updateReport(reportId, agencyId, patch) {
    const row = mockDb().reports.find((r) => r.id === reportId && r.agency_id === agencyId);
    if (row) Object.assign(row, clone(patch));
    saveMockDb();
  },

  async listReviews(sessionId) {
    return clone(
      mockDb().interview_reviews
        .filter((r) => r.session_id === sessionId)
        .sort((a, b) => a.attempt_number - b.attempt_number),
    );
  },
  async setReviewLevel(attempt, criterion, level) {
    const { criteria } = reviewRow(attempt);
    if (level) criteria[criterion] = level;
    else delete criteria[criterion];
    saveMockDb();
  },
  async saveNotes(attempt, notes, loadedVersion) {
    const saved = mockDb().interview_reviews.find((r) => isOf(r, attempt));
    if ((saved?.notes_version ?? 0) !== loadedVersion) return null;
    const row = reviewRow(attempt);
    row.notes = notes;
    row.notes_version += 1;
    saveMockDb();
    return row.notes_version;
  },
};
