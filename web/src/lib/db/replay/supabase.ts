import "server-only";
import { supabaseAdmin } from "@/lib/db/client";
import type { ReplayStore, ReviewedAttempt } from "@/lib/db/replay/types";
import type { InterviewRecording, InterviewReview, RecordingConsent, TavusConversationLink } from "@/lib/db/types";

const sb = () => supabaseAdmin();
const PAGE = 1000;
const IDS_PER_REQUEST = 100;

function check<T>(result: { data: T; error: { message: string } | null }): T {
  if (result.error) throw new Error(result.error.message);
  return result.data;
}

const reviewed = (a: ReviewedAttempt) => ({
  p_session: a.session_id, p_agency: a.agency_id, p_attempt: a.attempt_number, p_recruiter: a.updated_by,
});

export const supabaseReplay: ReplayStore = {
  async saveConsent(input) {
    check(await sb().from("recording_consents").upsert(input, { onConflict: "session_id,attempt_number" }));
  },
  async listConsents(sessionId) {
    return check(
      await sb().from("recording_consents").select("*").eq("session_id", sessionId).order("attempt_number"),
    ) as RecordingConsent[];
  },

  async createRecording(input) {
    return check(await sb().from("interview_recordings").insert(input).select("*").single()) as InterviewRecording;
  },
  async getRecording(id) {
    return check(
      await sb().from("interview_recordings").select("*").eq("id", id).maybeSingle(),
    ) as InterviewRecording | null;
  },
  async listRecordings(filter) {
    const all: InterviewRecording[] = [];
    for (let from = 0; ; from += PAGE) {
      let q = sb().from("interview_recordings").select("*");
      if ("sessionId" in filter) q = q.eq("session_id", filter.sessionId);
      else if ("jobId" in filter) q = q.eq("job_id", filter.jobId);
      else q = q.in("status", filter.statuses);
      const rows = check(
        await q.order("attempt_number").order("part").order("created_at").order("id").range(from, from + PAGE - 1),
      ) as InterviewRecording[];
      all.push(...rows);
      if (rows.length < PAGE) return all;
    }
  },
  async updateRecording(id, patch, onlyIf) {
    return check(
      await sb().from("interview_recordings").update(patch).eq("id", id).in("status", onlyIf).select("*").maybeSingle(),
    ) as InterviewRecording | null;
  },
  async liveRecordingIds(ids) {
    const live = new Set<string>();
    for (let i = 0; i < ids.length; i += IDS_PER_REQUEST) {
      const rows = check(
        await sb()
          .from("interview_recordings")
          .select("id")
          .in("id", ids.slice(i, i + IDS_PER_REQUEST))
          .not("status", "in", "(deleting,deleted)"),
      ) as { id: string }[];
      for (const row of rows) live.add(row.id);
    }
    return live;
  },

  async linkConversation(input) {
    check(
      await sb().from("tavus_conversations").upsert(input, { onConflict: "conversation_id", ignoreDuplicates: true }),
    );
  },
  async getConversation(conversationId) {
    return check(
      await sb().from("tavus_conversations").select("*").eq("conversation_id", conversationId).maybeSingle(),
    ) as TavusConversationLink | null;
  },
  async listConversations(sessionId, attempt) {
    return check(
      await sb().from("tavus_conversations").select("*").eq("session_id", sessionId).eq("attempt_number", attempt),
    ) as TavusConversationLink[];
  },
  async markTranscriptReceived(conversationId) {
    check(
      await sb()
        .from("tavus_conversations")
        .update({ transcript_received_at: new Date().toISOString() })
        .eq("conversation_id", conversationId),
    );
  },

  async replaceAttemptTurns(sessionId, agencyId, attempt, turns) {
    check(
      await sb().rpc("replace_attempt_turns", {
        p_session: sessionId, p_agency: agencyId, p_attempt: attempt, p_turns: turns,
      }),
    );
  },
  async updateReport(reportId, agencyId, patch) {
    check(await sb().from("reports").update(patch).eq("id", reportId).eq("agency_id", agencyId));
  },

  async listReviews(sessionId) {
    return check(
      await sb().from("interview_reviews").select("*").eq("session_id", sessionId).order("attempt_number"),
    ) as InterviewReview[];
  },
  async setReviewLevel(attempt, criterion, level) {
    check(await sb().rpc("set_review_level", { ...reviewed(attempt), p_criterion: criterion, p_level: level }));
  },
  async saveNotes(attempt, notes, loadedVersion) {
    return check(
      await sb().rpc("save_review_notes", { ...reviewed(attempt), p_notes: notes, p_loaded_version: loadedVersion }),
    ) as number | null;
  },
};
