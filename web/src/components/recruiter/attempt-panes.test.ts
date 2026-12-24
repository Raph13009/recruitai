import { describe, expect, it } from "vitest";
import { buildAttemptPanes } from "@/components/recruiter/attempt-panes";
import type { InterviewRecording, InterviewReview, Report, TranscriptTurn } from "@/lib/db/types";
import { silentAnalysis, type InterviewAnalysis } from "@/lib/interview/analysis";
import { emptyMemory } from "@/lib/interview/memory";
import { buildReport } from "@/lib/interview/report";
import { testLogisticsBrief } from "@/lib/job.test-fixture";

const now = new Date("2026-12-23T10:00:00.000Z");
const recording = (patch: Partial<InterviewRecording>): InterviewRecording => ({
  id: "r", agency_id: "a", session_id: "s", job_id: "j", attempt_number: 1, part: 1, status: "ready",
  mime_type: "video/webm", incomplete: false, size_bytes: 1, duration_seconds: 10, started_at: now.toISOString(),
  created_at: now.toISOString(), expires_at: "2027-02-21T10:00:00.000Z", deleted_at: null, deletion_reason: null, ...patch,
});
const replay = (...recordings: InterviewRecording[]) =>
  buildAttemptPanes({
    maxAttempts: 1, attemptsUsed: 1, reports: [], transcriptsByAttempt: new Map(), recordings, consents: [], reviews: [], now,
  })[0].replay;

describe("the video of an attempt", () => {
  it("is incomplete when one of its parts is missing", () => {
    expect(replay(recording({})).incomplete).toBe(false);
    expect(replay(recording({ incomplete: true })).incomplete).toBe(true);
    expect(replay(recording({ status: "failed" }), recording({ id: "r2", part: 2 }))).toMatchObject({
      state: "ready", incomplete: true,
    });
  });

  it("can be deleted while a part still has files", () => {
    expect(replay(recording({})).deletable).toBe(true);
    expect(replay(recording({ status: "processing" }))).toMatchObject({ state: "processing", deletable: true });
    expect(replay(recording({ status: "deleted" })).deletable).toBe(false);
    expect(replay(recording({ status: "failed" })).deletable).toBe(false);
  });
});

describe("the analysis of an attempt", () => {
  const T0 = now.toISOString();
  const report = (endReason: "left" | "completed", analysis: InterviewAnalysis | null = null): Report => ({
    id: "r", session_id: "s", agency_id: "a", attempt_number: 1, created_at: T0, analysis,
    content: buildReport({
      sessionId: "s", candidateLabel: "x", isSynthetic: false, mode: "audio", endReason, durationSeconds: 60,
      job: testLogisticsBrief("2026-11-17"), memory: emptyMemory(), transcriptTurns: 1,
    }),
  });
  const turns: TranscriptTurn[] = [{
    id: "t1", session_id: "s", agency_id: "a", attempt_number: 1, seq: 1, role: "candidate", text: "Bonjour",
    created_at: T0, started_at: null, duration_seconds: null, conversation_id: null,
  }];
  const review = (attempt_number: number): InterviewReview => ({
    session_id: "s", agency_id: "a", attempt_number, criteria: {}, notes: `note ${attempt_number}`, notes_version: 1, updated_by: null, updated_at: T0,
  });
  const pane = (saved: Report, reviews: InterviewReview[] = []) =>
    buildAttemptPanes({
      maxAttempts: 2, attemptsUsed: 1, reports: [saved], transcriptsByAttempt: new Map([[1, turns]]),
      recordings: [], consents: [], reviews, now,
    });

  it("is not expected when the candidate left too early", () => {
    expect(pane(report("left"))[0].incomplete).toBe(true);
    expect(pane(report("completed"))[0].incomplete).toBe(false);
    // An attempt that has not taken place is not incomplete.
    expect(pane(report("left"))[1].incomplete).toBe(false);
  });

  it("is shown when it was made before this rule", () => {
    expect(pane(report("left", silentAnalysis([])))[0]).toMatchObject({ incomplete: false, analysis: { version: 2 } });
  });

  it("reads a version 1 analysis", () => {
    const v1: InterviewAnalysis = {
      version: 1, generated_at: T0, approximate_times: true, summary: ["Résumé."], key_points: [], to_check: [],
    };
    expect(pane(report("completed", v1))[0].analysis).toEqual(v1);
  });

  it("comes with the review of the same attempt", () => {
    expect(pane(report("completed"), [review(2), review(1)]).map((p) => p.review?.notes)).toEqual(["note 1", "note 2"]);
  });
});
