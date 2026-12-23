import { describe, expect, it } from "vitest";
import type { InterviewRecording, RecordingConsent, TranscriptTurn } from "@/lib/db/types";
import { daysLeft, momentFor, replayState } from "@/lib/recording/moments";

const START = Date.parse("2026-12-23T10:00:00.000Z");
const at = (seconds: number) => new Date(START + seconds * 1000).toISOString();

const recording = (patch: Partial<InterviewRecording> = {}): InterviewRecording => ({
  id: "r1", agency_id: "a", session_id: "s", job_id: "j", attempt_number: 1, part: 1, status: "ready",
  mime_type: "video/webm", incomplete: false, size_bytes: 1, duration_seconds: 300, started_at: at(0),
  created_at: at(-2), expires_at: at(60 * 86_400), deleted_at: null, deletion_reason: null, ...patch,
});
const turn = (patch: Partial<TranscriptTurn> = {}): TranscriptTurn => ({
  id: "t", session_id: "s", agency_id: "a", attempt_number: 1, seq: 1, role: "candidate", text: "Bonjour",
  created_at: at(0), started_at: null, duration_seconds: null, conversation_id: null, ...patch,
});

describe("momentFor", () => {
  it("starts 2 seconds before the turn, inside the recording only", () => {
    const seconds = (started_at: string) => momentFor(turn({ started_at }), [recording()])?.seconds ?? null;
    expect(seconds(at(65))).toBe(63);
    expect(seconds(at(1))).toBe(0);
    expect(seconds(at(-1))).toBeNull();
    expect(seconds(at(301))).toBeNull();
  });

  it("finds the part that contains the turn", () => {
    const parts = [recording(), recording({ id: "r2", part: 2, started_at: at(400) })];
    expect(momentFor(turn({ started_at: at(410) }), parts)).toEqual({ recordingId: "r2", seconds: 8 });
    expect(momentFor(turn({ started_at: at(350) }), parts)).toBeNull();
  });

  it("estimates the start of a turn that has no exact time", () => {
    const seconds = (text: string) => momentFor(turn({ created_at: at(100), text }), [recording()])?.seconds;
    expect(seconds("x".repeat(150))).toBe(88);
    expect(seconds("x".repeat(5_000))).toBe(68);
  });

  it("uses the creation time of a recording that has no start time", () => {
    expect(momentFor(turn({ started_at: at(10) }), [recording({ started_at: null })])?.seconds).toBe(10);
  });

  it("gives nothing for a video that cannot be played", () => {
    expect(momentFor(turn({ started_at: at(65) }), [recording({ status: "processing" })])).toBeNull();
    expect(momentFor(turn({ started_at: at(65) }), [])).toBeNull();
  });
});

describe("replayState", () => {
  const consent = (accepted: boolean, camera: boolean): RecordingConsent => ({
    session_id: "s", agency_id: "a", attempt_number: 1, accepted, camera, text_version: "v", decided_at: at(0),
  });
  const now = new Date(START);

  it.each([
    ["ready", consent(true, true), [recording({ status: "failed" }), recording()]],
    ["processing", consent(true, true), [recording({ status: "processing" })]],
    ["processing", consent(true, true), [recording({ status: "recording" })]],
    ["deleted", consent(true, true), [recording({ status: "deleted" })]],
    ["deleted", consent(true, true), [recording({ status: "deleting" })]],
    ["deleted", consent(true, true), [recording({ expires_at: at(0) })]],
    ["failed", consent(true, true), [recording({ status: "failed" })]],
    ["failed", consent(true, true), []],
    ["refused", consent(false, false), []],
    // A refusal after a reconnection deletes the earlier part.
    ["refused", consent(false, false), [recording({ status: "deleted" })]],
    ["no_camera", consent(true, false), []],
    ["none", null, []],
  ] as const)("is %s", (expected, choice, recordings) => {
    expect(replayState(choice, [...recordings], now)).toBe(expected);
  });
});

it("counts the days that are left, rounded up", () => {
  const now = new Date(START);
  expect(daysLeft(at(14 * 86_400), now)).toBe(14);
  expect(daysLeft(at(13 * 86_400 + 1), now)).toBe(14);
  expect(daysLeft(at(-1), now)).toBe(0);
});
