import { randomUUID } from "node:crypto";
import { mkdirSync, utimesSync } from "node:fs";
import path from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { filesOf, startedInterview, storedRecording, uploadPieces, temporaryReplay } from "@/lib/recording/test-kit";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ refresh: vi.fn() }));
const signedIn = vi.hoisted(() => ({ recruiter: null as unknown }));
vi.mock("@/lib/auth/dal", () => ({
  requireRecruiter: async () => signedIn.recruiter,
  getCurrentRecruiter: async () => signedIn.recruiter,
}));

const cleanup = temporaryReplay();
let db: typeof import("@/lib/db");
let replay: typeof import("@/lib/db/replay");
let service: typeof import("@/lib/recording/service");
let lifecycle: typeof import("@/lib/recording/lifecycle");
let storage: import("@/lib/recording/storage").ReplayStorage;
let interview: Awaited<ReturnType<typeof startedInterview>>;

const HOUR = 3_600_000;

beforeAll(async () => {
  db = await import("@/lib/db");
  replay = await import("@/lib/db/replay");
  service = await import("@/lib/recording/service");
  lifecycle = await import("@/lib/recording/lifecycle");
  storage = (await import("@/lib/recording/storage")).replayStorage()!;
});
beforeEach(async () => {
  interview = await startedInterview();
});
afterEach(() => {
  vi.restoreAllMocks();
});
afterAll(cleanup);

const as = (role: "owner" | "member", who = interview) => {
  signedIn.recruiter = {
    id: who.owner.id, full_name: "R", email: who.owner.email, role,
    agency: { id: who.agencyId, name: "Replay", branding: {} },
  };
};

const readyVideo = async (patch = {}) => {
  const rec = await storedRecording(interview, { status: "ready", ...patch });
  await uploadPieces(rec, [1]);
  return rec;
};

const postJob = async (body: unknown) => {
  const { POST } = await import("@/app/api/recruiter/jobs/route");
  return POST(new Request("http://localhost/x", { method: "POST", body: JSON.stringify(body) }));
};

describe("closing a job", () => {
  it.each([
    ["the job page", () => db.setJobStatus(interview.agencyId, interview.job.id, "closed")],
    ["the job form", () => db.upsertJob(interview.agencyId, { id: interview.job.id, facts: interview.job.facts, status: "closed" })],
    ["the API", async () => {
      as("owner");
      expect((await postJob({ id: interview.job.id, facts: interview.job.facts, status: "closed" })).status).toBe(200);
    }],
  ])("deletes its videos from %s", async (_, close) => {
    const rec = await readyVideo();
    await close();
    expect((await db.getJob(interview.agencyId, interview.job.id))?.status).toBe("closed");
    expect(await replay.getRecording(rec.id)).toMatchObject({ status: "deleted", deletion_reason: "job_closed" });
    expect((await replay.getRecording(rec.id))?.deleted_at).toBeTruthy();
    expect(await filesOf(rec)).toEqual([]);

    await db.setJobStatus(interview.agencyId, interview.job.id, "open");
    expect((await replay.getRecording(rec.id))?.status).toBe("deleted");
  });

  it("keeps the videos when the job sheet changes", async () => {
    const rec = await readyVideo();
    await db.upsertJob(interview.agencyId, { id: interview.job.id, facts: interview.job.facts, status: "open" });
    expect((await replay.getRecording(rec.id))?.status).toBe("ready");
  });

  it("does not let an assembly bring the video back", async () => {
    const rec = await storedRecording(interview, { status: "processing" });
    await uploadPieces(rec, [1, 2]);
    const realPut = storage.put.bind(storage);
    let release = () => {};
    const waiting = new Promise<void>((reached) => {
      vi.spyOn(storage, "put").mockImplementationOnce(async (...args) => {
        reached();
        await new Promise<void>((go) => (release = go));
        return realPut(...args);
      });
    });
    const assembly = service.assembleRecording(rec.id);
    await waiting;
    await db.setJobStatus(interview.agencyId, interview.job.id, "closed");
    release();
    await assembly;
    expect((await replay.getRecording(rec.id))?.status).toBe("deleted");
    expect(await filesOf(rec)).toEqual([]);
  });

  it("still closes when the storage is down, and deletes the files later", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const rec = await readyVideo();
    const down = vi.spyOn(storage, "remove").mockRejectedValue(new Error("storage down"));
    expect((await db.setJobStatus(interview.agencyId, interview.job.id, "closed"))?.status).toBe("closed");
    expect(await replay.getRecording(rec.id)).toMatchObject({ status: "deleting", deletion_reason: "job_closed" });
    down.mockRestore();
    expect((await lifecycle.runRecordingSweep()).retried).toBe(1);
    expect(await replay.getRecording(rec.id)).toMatchObject({ status: "deleted", deletion_reason: "job_closed" });
    expect(await filesOf(rec)).toEqual([]);
  });

  it("counts the videos that closing would delete", async () => {
    await readyVideo();
    await storedRecording(interview, { status: "failed", part: 2 });
    expect(await lifecycle.countJobVideos(interview.agencyId, interview.job.id)).toBe(1);
    expect(await lifecycle.countJobVideos(randomUUID(), interview.job.id)).toBe(0);
  });
});

describe("daily sweep", () => {
  it("deletes a video one second after its date and keeps one that has a second left", async () => {
    const now = new Date();
    const late = await readyVideo({ expires_at: new Date(now.getTime() - 1000).toISOString() });
    const kept = await readyVideo({ part: 2, expires_at: new Date(now.getTime() + 1000).toISOString() });
    await lifecycle.runRecordingSweep(now);
    expect(await replay.getRecording(late.id)).toMatchObject({ status: "deleted", deletion_reason: "expired" });
    expect(await filesOf(late)).toEqual([]);
    expect((await replay.getRecording(kept.id))?.status).toBe("ready");
    expect(await filesOf(kept)).toHaveLength(1);
    // It expires during the next tests, which count the deleted files.
    await lifecycle.runRecordingSweep(new Date(now.getTime() + 1000));
    expect((await replay.getRecording(kept.id))?.status).toBe("deleted");
  });

  it("deletes a video that a closed job still has", async () => {
    await db.setJobStatus(interview.agencyId, interview.job.id, "closed");
    const rec = await readyVideo();
    await lifecycle.runRecordingSweep();
    expect(await replay.getRecording(rec.id)).toMatchObject({ status: "deleted", deletion_reason: "job_closed" });
  });

  it("assembles the oldest abandoned recordings, 10 at a time", async () => {
    const ids: string[] = [];
    for (let i = 0; i < 11; i++) {
      const rec = await storedRecording(interview, {
        part: i + 1, status: i % 2 ? "processing" : "recording",
        created_at: new Date(Date.now() - (20 - i) * HOUR).toISOString(),
      });
      await uploadPieces(rec, [1, 2]);
      ids.push(rec.id);
    }
    const running = await storedRecording(interview, { part: 20 });
    expect((await lifecycle.runRecordingSweep()).assembled).toBe(10);
    const states = await Promise.all(ids.map(async (id) => (await replay.getRecording(id))!));
    expect(states.map((r) => r.status)).toEqual([...Array(10).fill("ready"), "recording"]);
    expect(states[0].incomplete).toBe(true);
    expect((await replay.getRecording(running.id))?.status).toBe("recording");
    await lifecycle.runRecordingSweep();
  });

  const orphan = async (ageMs: number) => {
    const rec = { id: randomUUID(), agency_id: "gone", session_id: "gone", mime_type: "video/webm" as const };
    const { videoKey } = await import("@/lib/recording/storage");
    const { dataFile } = await import("@/lib/data-dir");
    await storage.put(videoKey(rec), new Uint8Array([1]), rec.mime_type);
    const then = new Date(Date.now() - ageMs);
    mkdirSync(path.dirname(dataFile(videoKey(rec))), { recursive: true });
    utimesSync(dataFile(videoKey(rec)), then, then);
    return videoKey(rec);
  };
  const stored = async () => (await storage.list("interviews/gone/")).map((o) => o.key);

  it("removes old files without a recording and keeps recent ones", async () => {
    const old = await orphan(2 * HOUR);
    const recent = await orphan(HOUR / 2);
    expect((await lifecycle.runRecordingSweep()).orphans).toBe(1);
    expect(await stored()).not.toContain(old);
    expect(await stored()).toContain(recent);
    await storage.remove([recent]);
  });

  it("deletes no file when the database does not answer", async () => {
    const old = await orphan(2 * HOUR);
    const { mockReplay } = await import("@/lib/db/replay/mock");
    vi.spyOn(mockReplay, "liveRecordingIds").mockRejectedValue(new Error("database down"));
    const remove = vi.spyOn(storage, "remove");
    await expect(lifecycle.runRecordingSweep()).rejects.toThrow("database down");
    expect(remove).not.toHaveBeenCalled();
    expect(await stored()).toContain(old);
    await storage.remove([old]);
  });

  it("refuses to run in production without a database", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const run = lifecycle.runRecordingSweep();
    vi.stubEnv("NODE_ENV", "test");
    await expect(run).rejects.toThrow("no database");
  });

  it("logs an error when a video stays more than a day after its date", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    await readyVideo({ expires_at: new Date(Date.now() - 25 * HOUR).toISOString() });
    const down = vi.spyOn(storage, "remove").mockRejectedValue(new Error("storage down"));
    expect((await lifecycle.runRecordingSweep()).overdue).toBe(1);
    expect(log).toHaveBeenCalledWith("[recordings] overdue videos", 1);
    down.mockRestore();
    expect((await lifecycle.runRecordingSweep()).overdue).toBe(0);
  });
});

describe("deleting an interview", () => {
  it("deletes its videos", async () => {
    const rec = await readyVideo();
    expect(await db.deleteSession(interview.agencyId, interview.sessionId)).toBe(true);
    expect(await filesOf(rec)).toEqual([]);
  });

  it("does not touch the videos of another agency", async () => {
    const rec = await readyVideo();
    expect(await db.deleteSession(randomUUID(), interview.sessionId)).toBe(false);
    expect((await replay.getRecording(rec.id))?.status).toBe("ready");
    expect(await filesOf(rec)).toHaveLength(1);
  });

  it("works when the storage is down", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const rec = await readyVideo();
    const down = vi.spyOn(storage, "remove").mockRejectedValue(new Error("storage down"));
    expect(await db.deleteSession(interview.agencyId, interview.sessionId)).toBe(true);
    down.mockRestore();
    expect(await db.getSession(interview.agencyId, interview.sessionId)).toBeNull();
    expect(await replay.liveRecordingIds([rec.id])).toEqual(new Set());
    expect(await filesOf(rec)).toHaveLength(1);
    await storage.remove((await storage.list(`interviews/${interview.agencyId}/`)).map((o) => o.key));
  });
});

describe("access", () => {
  const remove = async (attempt = 1) => {
    const { removeAttemptVideos } = await import("@/app/actions/recordings");
    const form = new FormData();
    form.set("session", interview.sessionId);
    form.set("attempt", String(attempt));
    await removeAttemptVideos(form);
  };

  it("lets any recruiter of the agency delete a video, and nobody else", async () => {
    const rec = await readyVideo();
    as("owner", await startedInterview());
    await remove();
    expect((await replay.getRecording(rec.id))?.status).toBe("ready");
    as("member");
    await remove();
    expect(await replay.getRecording(rec.id)).toMatchObject({ status: "deleted", deletion_reason: "manual" });
  });

  it("deletes the parts that are not assembled yet, so that no video comes back", async () => {
    const old = new Date(Date.now() - 2 * HOUR).toISOString();
    const stuck = await storedRecording(interview, { created_at: old });
    await uploadPieces(stuck, [1, 2]);
    const rec = await readyVideo({ part: 2 });
    const other = await readyVideo({ attempt_number: 2 });
    as("member");
    await remove();
    await lifecycle.runRecordingSweep();
    expect((await replay.getRecording(stuck.id))?.status).toBe("deleted");
    expect((await replay.getRecording(rec.id))?.status).toBe("deleted");
    expect(await filesOf(stuck)).toEqual([]);
    expect((await replay.getRecording(other.id))?.status).toBe("ready");
  });

  it("does not let a member change a job", async () => {
    const rec = await readyVideo();
    as("member");
    const { id, facts } = interview.job;
    expect((await postJob({ id, facts, status: "closed" })).status).toBe(403);
    expect((await replay.getRecording(rec.id))?.status).toBe("ready");
    expect((await postJob({ id, facts })).status).toBe(403);
    as("owner");
    expect((await postJob({ id, facts })).status).toBe(200);
  });

  it("protects the daily job with a secret", async () => {
    const { GET } = await import("@/app/api/cron/recordings/route");
    const call = (authorization?: string) =>
      GET(new Request("http://localhost/x", { headers: authorization ? { authorization } : {} }));
    expect((await call("Bearer ")).status).toBe(401);
    expect((await call("Bearer undefined")).status).toBe(401);
    vi.stubEnv("CRON_SECRET", "s3cret");
    expect((await call()).status).toBe(401);
    expect((await call("Bearer wrong")).status).toBe(401);
    const ok = await call("Bearer s3cret");
    expect(ok.status).toBe(200);
    expect(await ok.json()).toHaveProperty("purged");
  });
});

it("deletes the parts of an attempt when the candidate then refuses the recording", async () => {
  for (const key of ["GEMINI_API_KEY", "google_api_key", "OPENAI_API_KEY", "TAVUS_API_KEY"]) vi.stubEnv(key, "");
  const { POST } = await import("@/app/api/sessions/[token]/live/route");
  const earlier = await readyVideo({ attempt_number: 1 });
  const answer = (accepted: boolean) =>
    POST(
      new Request("http://localhost/x", { method: "POST", body: JSON.stringify({ recording: { accepted, camera: accepted } }) }),
      { params: Promise.resolve({ token: interview.token }) },
    );
  await answer(true);
  expect((await replay.getRecording(earlier.id))?.status).toBe("ready");
  await answer(false);
  expect((await replay.getRecording(earlier.id))?.status).toBe("deleted");
});
