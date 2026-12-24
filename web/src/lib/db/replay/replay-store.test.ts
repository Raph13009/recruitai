import { randomUUID } from "node:crypto";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { InterviewRecording, RecordingConsent, TranscriptTurn } from "@/lib/db/types";

vi.mock("server-only", () => ({}));

let db: typeof import("@/lib/db");
let replay: typeof import("@/lib/db/replay");
let agencyId: string;
let jobId: string;
let sessionId: string;
let token: string;

beforeAll(async () => {
  process.env.USE_MOCK_DB ??= "true";
  process.env.MOCK_DB_PERSIST = "false";
  process.env.SESSION_SECRET ??= "test-session-secret-with-entropy-xx";
  db = await import("@/lib/db");
  replay = await import("@/lib/db/replay");
  const owner = await db.createAgencyWithRecruiter({
    agencyName: "Replay", fullName: "Owner", email: `replay-${randomUUID()}@example.test`, password: "password-ok",
  });
  agencyId = owner!.agency_id;
  jobId = (await db.listJobs(agencyId))[0].id;
});

beforeEach(async () => {
  const session = await db.createSession(agencyId, { jobId, candidateLabel: "Cand", maxAttempts: 2 });
  sessionId = session!.id;
  token = session!.token;
});

const recording = (patch: Partial<InterviewRecording> = {}): InterviewRecording => ({
  id: randomUUID(), agency_id: agencyId, session_id: sessionId, job_id: jobId, attempt_number: 1, part: 1,
  status: "recording", mime_type: "video/webm", incomplete: false, size_bytes: null, duration_seconds: null,
  started_at: null, created_at: "2026-12-23T10:00:00.000Z", expires_at: "2027-02-21T10:00:00.000Z",
  deleted_at: null, deletion_reason: null, ...patch,
});

const consent = (patch: Partial<RecordingConsent> = {}): RecordingConsent => ({
  session_id: sessionId, agency_id: agencyId, attempt_number: 1, accepted: true, camera: true,
  text_version: "v1", decided_at: "2026-12-23T10:00:00.000Z", ...patch,
});

const turn = (patch: Partial<TranscriptTurn> = {}): TranscriptTurn => ({
  id: randomUUID(), session_id: sessionId, agency_id: agencyId, attempt_number: 1, seq: 1, role: "candidate",
  text: "texte", created_at: "2026-12-23T10:00:00.000Z", started_at: null, duration_seconds: null,
  conversation_id: null, ...patch,
});

describe("recordings", () => {
  it("updates a recording only from an allowed status", async () => {
    const rec = await replay.createRecording(recording({ status: "deleting" }));
    expect(await replay.updateRecording(rec.id, { status: "ready" }, ["processing"])).toBeNull();
    expect((await replay.getRecording(rec.id))?.status).toBe("deleting");
    expect((await replay.updateRecording(rec.id, { status: "deleted" }, ["deleting"]))?.status).toBe("deleted");
  });

  it("does not list deleted recordings as live", async () => {
    const live = await replay.createRecording(recording({ status: "ready" }));
    const gone = await replay.createRecording(recording({ status: "deleted", part: 2 }));
    const going = await replay.createRecording(recording({ status: "deleting", part: 3 }));
    expect(await replay.liveRecordingIds([live.id, gone.id, going.id, randomUUID()])).toEqual(new Set([live.id]));
    expect(await replay.liveRecordingIds([])).toEqual(new Set());
  });

  it("filters recordings by session and by status", async () => {
    const mine = await replay.createRecording(recording({ part: 2 }));
    const first = await replay.createRecording(recording({ part: 1, status: "failed" }));
    expect((await replay.listRecordings({ sessionId })).map((r) => r.id)).toEqual([first.id, mine.id]);
    const failed = await replay.listRecordings({ statuses: ["failed"] });
    expect(failed.map((r) => r.id)).toContain(first.id);
    expect(failed.map((r) => r.id)).not.toContain(mine.id);
  });
});

describe("consents", () => {
  it("keeps one consent per attempt, with the last choice", async () => {
    await replay.saveConsent(consent({ attempt_number: 1, accepted: true }));
    await replay.saveConsent(consent({ attempt_number: 1, accepted: false }));
    expect((await replay.listConsents(sessionId)).map((c) => c.accepted)).toEqual([false]);
  });
});

describe("Tavus conversations", () => {
  it("links a conversation to its attempt and notes the transcript", async () => {
    const id = `c-${randomUUID()}`;
    await replay.linkConversation({
      conversation_id: id, session_id: sessionId, agency_id: agencyId, attempt_number: 1,
      created_at: "2026-12-23T10:00:00.000Z",
    });
    expect((await replay.getConversation(id))?.transcript_received_at).toBeNull();
    await replay.markTranscriptReceived(id);
    expect((await replay.listConversations(sessionId, 1))[0].transcript_received_at).toBeTruthy();
    expect(await replay.listConversations(sessionId, 2)).toEqual([]);
  });
});

describe("timed turns", () => {
  it("replaces the turns of one attempt only", async () => {
    await replay.replaceAttemptTurns(sessionId, agencyId, 1, [turn({ text: "premier essai" })]);
    await replay.replaceAttemptTurns(sessionId, agencyId, 2, [turn({ attempt_number: 2, text: "ancien" })]);
    await replay.replaceAttemptTurns(sessionId, agencyId, 2, [turn({ attempt_number: 2, text: "nouveau" })]);
    expect((await db.getTranscript(sessionId, 1)).map((t) => t.text)).toEqual(["premier essai"]);
    expect((await db.getTranscript(sessionId, 2)).map((t) => t.text)).toEqual(["nouveau"]);
  });

  it("notes the conversation of a turn written by the browser", async () => {
    await db.appendTranscript(token, [{ role: "candidate", text: "Bonjour" }], "conv-1");
    await db.appendTranscript(token, [{ role: "candidate", text: "Suite" }]);
    const turns = await db.getTranscript(sessionId, 1);
    expect(turns.map((t) => t.conversation_id)).toEqual(["conv-1", null]);
    expect(turns[0].started_at).toBeNull();
  });
});

describe("reports", () => {
  it("stores the analysis next to the factual report", async () => {
    await db.markStarted(token, "audio", "demo");
    const report = await db.completeSession(token, "completed", "audio");
    expect(report!.analysis).toBeNull();
    const analysis = {
      version: 1 as const, generated_at: "2026-12-23T10:00:00.000Z", approximate_times: true,
      summary: ["Résumé."], key_points: [], to_check: [],
    };
    await replay.updateReport(report!.id, agencyId, { analysis });
    expect((await db.getReport(sessionId, 1))?.analysis).toEqual(analysis);
    expect((await db.getReport(sessionId, 1))?.content).toEqual(report!.content);
  });
});

it("forgets everything when the interview is deleted", async () => {
  const rec = await replay.createRecording(recording());
  await replay.saveConsent(consent());
  expect(await db.deleteSession(agencyId, sessionId)).toBe(true);
  expect(await replay.getRecording(rec.id)).toBeNull();
  expect(await replay.listConsents(sessionId)).toEqual([]);
});

it("reads a file saved before the reviews existed", async () => {
  const { mkdtempSync, rmSync, writeFileSync } = await import("node:fs");
  const dir = mkdtempSync(`${(await import("node:os")).tmpdir()}/old-store-`);
  const { mockDb } = await import("@/lib/db/mock");
  writeFileSync(`${dir}/store.json`, JSON.stringify({ ...mockDb(), interview_reviews: undefined }));
  const state = globalThis as unknown as { __recruitaiDb?: unknown };
  const current = state.__recruitaiDb;
  vi.stubEnv("RECRUITAI_DATA_DIR", dir);
  vi.stubEnv("MOCK_DB_PERSIST", "true");
  state.__recruitaiDb = undefined;
  try {
    expect((await db.getSession(agencyId, sessionId))?.id).toBe(sessionId);
    expect(await replay.listReviews(sessionId)).toEqual([]);
  } finally {
    vi.unstubAllEnvs();
    state.__recruitaiDb = current;
    rmSync(dir, { recursive: true, force: true });
  }
});
