// Shared setup for the replay tests: mock database, videos in a temporary folder.
import { randomUUID } from "node:crypto";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { vi } from "vitest";
import type { InterviewRecording } from "@/lib/db/types";

const FIXTURES = path.join(__dirname, "fixtures");

export const fixturePieces = (kind: "mp4" | "webm") =>
  readdirSync(path.join(FIXTURES, kind)).sort()
    .map((name) => new Uint8Array(readFileSync(path.join(FIXTURES, kind, name))));

/** Call before importing any module that reads the environment. Returns the cleanup. */
export function useTemporaryReplay(): () => void {
  const dir = mkdtempSync(path.join(tmpdir(), "replay-kit-"));
  vi.stubEnv("USE_MOCK_DB", "true");
  vi.stubEnv("MOCK_DB_PERSIST", "false");
  vi.stubEnv("SESSION_SECRET", "test-session-secret-with-entropy-xx");
  vi.stubEnv("RECRUITAI_DATA_DIR", dir);
  return () => {
    vi.unstubAllEnvs();
    rmSync(dir, { recursive: true, force: true });
  };
}

/** A new agency with an open job and one interview that is in progress. */
export async function startedInterview(maxAttempts = 1) {
  const db = await import("@/lib/db");
  const owner = await db.createAgencyWithRecruiter({
    agencyName: "Replay", fullName: "Owner", email: `kit-${randomUUID()}@example.test`, password: "password-ok",
  });
  const agencyId = owner!.agency_id;
  const job = (await db.listJobs(agencyId))[0];
  const session = await db.createSession(agencyId, { jobId: job.id, candidateLabel: "Cand", maxAttempts });
  await db.markStarted(session!.token, "audio", "demo");
  return { owner: owner!, agencyId, job, sessionId: session!.id, token: session!.token };
}

export async function storedRecording(
  owner: { agencyId: string; sessionId: string; job: { id: string } },
  patch: Partial<InterviewRecording> = {},
): Promise<InterviewRecording> {
  const { createRecording } = await import("@/lib/db/replay");
  const created = patch.created_at ?? new Date().toISOString();
  return createRecording({
    id: randomUUID(), agency_id: owner.agencyId, session_id: owner.sessionId, job_id: owner.job.id,
    attempt_number: 1, part: 1, status: "recording", mime_type: "video/webm", incomplete: false,
    size_bytes: null, duration_seconds: null, started_at: null, created_at: created,
    expires_at: new Date(Date.parse(created) + 60 * 86_400_000).toISOString(),
    deleted_at: null, deletion_reason: null, ...patch,
  });
}

export async function filesOf(recording: InterviewRecording): Promise<string[]> {
  const { recordingPrefix, replayStorage } = await import("@/lib/recording/storage");
  const prefix = recordingPrefix(recording);
  return (await replayStorage()!.list(prefix)).map((o) => o.key.slice(prefix.length));
}

export async function uploadPieces(recording: InterviewRecording, indexes: number[]): Promise<void> {
  const { pieceKey, replayStorage } = await import("@/lib/recording/storage");
  const pieces = fixturePieces(recording.mime_type === "video/mp4" ? "mp4" : "webm");
  for (const i of indexes) await replayStorage()!.put(pieceKey(recording, i), pieces[i - 1], recording.mime_type);
}
