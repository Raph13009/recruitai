import "server-only";
import type { QueryResultRow } from "pg";
import { query, withTransaction } from "@/lib/db/pg";
import type { ReplayStore } from "@/lib/db/replay/types";
import type { InterviewRecording, RecordingConsent, TavusConversationLink } from "@/lib/db/types";

/** The driver returns dates and numerics as objects and strings; the row types want ISO strings and numbers. */
function plain<T>(row: QueryResultRow): T {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(row)) out[key] = value instanceof Date ? value.toISOString() : value;
  for (const key of ["size_bytes", "duration_seconds"]) {
    if (typeof out[key] === "string") out[key] = Number(out[key]);
  }
  return out as T;
}

const one = <T>(rows: QueryResultRow[]): T | null => (rows[0] ? plain<T>(rows[0]) : null);

const RECORDING_COLUMNS = [
  "id", "agency_id", "session_id", "job_id", "attempt_number", "part", "status", "mime_type", "incomplete",
  "size_bytes", "duration_seconds", "started_at", "created_at", "expires_at", "deleted_at", "deletion_reason",
] as const satisfies readonly (keyof InterviewRecording)[];

export const postgresReplay: ReplayStore = {
  async saveConsent(c) {
    await query(
      `insert into recording_consents
         (session_id, agency_id, attempt_number, accepted, camera, text_version, decided_at)
       values ($1,$2,$3,$4,$5,$6,$7)
       on conflict (session_id, attempt_number) do update
         set accepted = excluded.accepted, camera = excluded.camera,
             text_version = excluded.text_version, decided_at = excluded.decided_at`,
      [c.session_id, c.agency_id, c.attempt_number, c.accepted, c.camera, c.text_version, c.decided_at],
    );
  },
  async listConsents(sessionId) {
    const { rows } = await query(
      `select * from recording_consents where session_id = $1 order by attempt_number`, [sessionId],
    );
    return rows.map((r) => plain<RecordingConsent>(r));
  },

  async createRecording(input) {
    const { rows } = await query(
      `insert into interview_recordings (${RECORDING_COLUMNS.join(", ")})
       values (${RECORDING_COLUMNS.map((_, i) => `$${i + 1}`).join(", ")}) returning *`,
      RECORDING_COLUMNS.map((c) => input[c]),
    );
    return plain<InterviewRecording>(rows[0]);
  },
  async getRecording(id) {
    return one<InterviewRecording>((await query(`select * from interview_recordings where id = $1`, [id])).rows);
  },
  async listRecordings(filter) {
    const [where, value] =
      "sessionId" in filter ? ["session_id = $1", filter.sessionId]
      : "jobId" in filter ? ["job_id = $1", filter.jobId]
      : ["status = any($1::text[])", filter.statuses];
    const { rows } = await query(
      `select * from interview_recordings where ${where} order by attempt_number, part, created_at, id`, [value],
    );
    return rows.map((r) => plain<InterviewRecording>(r));
  },
  async updateRecording(id, patch, onlyIf) {
    const columns = RECORDING_COLUMNS.filter((c) => patch[c] !== undefined);
    if (!columns.length) return null;
    const { rows } = await query(
      `update interview_recordings set ${columns.map((c, i) => `${c} = $${i + 3}`).join(", ")}
       where id = $1 and status = any($2::text[]) returning *`,
      [id, onlyIf, ...columns.map((c) => patch[c])],
    );
    return one<InterviewRecording>(rows);
  },
  async liveRecordingIds(ids) {
    if (!ids.length) return new Set();
    const { rows } = await query<{ id: string }>(
      `select id from interview_recordings where id = any($1::uuid[]) and status not in ('deleting', 'deleted')`,
      [ids],
    );
    return new Set(rows.map((r) => r.id));
  },

  async linkConversation(c) {
    await query(
      `insert into tavus_conversations (conversation_id, session_id, agency_id, attempt_number, created_at)
       values ($1,$2,$3,$4,$5) on conflict (conversation_id) do nothing`,
      [c.conversation_id, c.session_id, c.agency_id, c.attempt_number, c.created_at],
    );
  },
  async getConversation(conversationId) {
    const { rows } = await query(`select * from tavus_conversations where conversation_id = $1`, [conversationId]);
    return one<TavusConversationLink>(rows);
  },
  async listConversations(sessionId, attempt) {
    const { rows } = await query(
      `select * from tavus_conversations where session_id = $1 and attempt_number = $2`, [sessionId, attempt],
    );
    return rows.map((r) => plain<TavusConversationLink>(r));
  },
  async markTranscriptReceived(conversationId) {
    await query(
      `update tavus_conversations set transcript_received_at = now() where conversation_id = $1`, [conversationId],
    );
  },

  async replaceAttemptTurns(sessionId, agencyId, attempt, turns) {
    await withTransaction(async (client) => {
      await client.query(
        `delete from transcripts where session_id = $1 and agency_id = $2 and attempt_number = $3`,
        [sessionId, agencyId, attempt],
      );
      for (const t of turns) {
        await client.query(
          `insert into transcripts
             (id, session_id, agency_id, attempt_number, seq, role, text, created_at,
              started_at, duration_seconds, conversation_id)
           values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
          [t.id, sessionId, agencyId, attempt, t.seq, t.role, t.text, t.created_at,
            t.started_at, t.duration_seconds, t.conversation_id],
        );
      }
    });
  },
  async updateReport(reportId, agencyId, patch) {
    await query(
      `update reports set content = coalesce($3::jsonb, content), analysis = coalesce($4::jsonb, analysis)
       where id = $1 and agency_id = $2`,
      [
        reportId, agencyId,
        patch.content ? JSON.stringify(patch.content) : null,
        patch.analysis ? JSON.stringify(patch.analysis) : null,
      ],
    );
  },

  // Supabase is the production database: the private Postgres schema has no `interview_reviews` table.
  async listReviews() {
    return [];
  },
  async setReviewLevel() {
    throw new Error("Interview reviews need Supabase.");
  },
  async saveNotes() {
    throw new Error("Interview reviews need Supabase.");
  },
};
