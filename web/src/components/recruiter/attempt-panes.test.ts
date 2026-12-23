import { describe, expect, it } from "vitest";
import { buildAttemptPanes } from "@/components/recruiter/attempt-panes";
import type { InterviewRecording } from "@/lib/db/types";

const now = new Date("2026-12-23T10:00:00.000Z");
const recording = (patch: Partial<InterviewRecording>): InterviewRecording => ({
  id: "r", agency_id: "a", session_id: "s", job_id: "j", attempt_number: 1, part: 1, status: "ready",
  mime_type: "video/webm", incomplete: false, size_bytes: 1, duration_seconds: 10, started_at: now.toISOString(),
  created_at: now.toISOString(), expires_at: "2027-02-21T10:00:00.000Z", deleted_at: null, deletion_reason: null, ...patch,
});
const replay = (...recordings: InterviewRecording[]) =>
  buildAttemptPanes({
    maxAttempts: 1, attemptsUsed: 1, reports: [], transcriptsByAttempt: new Map(), recordings, consents: [], now,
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
