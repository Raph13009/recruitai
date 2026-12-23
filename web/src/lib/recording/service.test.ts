import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { filesOf, startedInterview, storedRecording, uploadPieces, temporaryReplay } from "@/lib/recording/test-kit";

vi.mock("server-only", () => ({}));

const cleanup = temporaryReplay();
let db: typeof import("@/lib/db");
let replay: typeof import("@/lib/db/replay");
let service: typeof import("@/lib/recording/service");
let interview: Awaited<ReturnType<typeof startedInterview>>;

beforeAll(async () => {
  db = await import("@/lib/db");
  replay = await import("@/lib/db/replay");
  service = await import("@/lib/recording/service");
});
beforeEach(async () => {
  interview = await startedInterview();
});
afterAll(cleanup);

const consent = (patch: { accepted?: boolean; camera?: boolean } = {}) =>
  replay.saveConsent({
    session_id: interview.sessionId, agency_id: interview.agencyId, attempt_number: 1, accepted: true, camera: true,
    text_version: service.CONSENT_TEXT_VERSION, decided_at: new Date().toISOString(), ...patch,
  });

describe("startRecording", () => {
  it("gives 120 upload links and a 60 day limit to a candidate who accepted", async () => {
    await consent();
    const started = await service.startRecording(interview.token, "video/webm");
    if ("error" in started) throw new Error(started.error);
    expect(started.urls).toHaveLength(120);
    expect(new Set(started.urls).size).toBe(120);
    expect(Math.abs(Date.parse(started.server_now) - Date.now())).toBeLessThan(2000);
    const row = (await replay.getRecording(started.recording_id))!;
    expect(row).toMatchObject({ status: "recording", part: 1, attempt_number: 1, job_id: interview.job.id });
    expect(Date.parse(row.expires_at) - Date.parse(row.created_at)).toBe(60 * 24 * 60 * 60 * 1000);
  });

  it.each([
    ["a refusal", () => consent({ accepted: false })],
    ["no camera", () => consent({ camera: false })],
    ["no answer", async () => {}],
  ])("refuses to record after %s", async (_, answer) => {
    await answer();
    expect(await service.startRecording(interview.token, "video/webm")).toMatchObject({ status: 403 });
    expect(await replay.listRecordings({ sessionId: interview.sessionId })).toEqual([]);
  });

  it.each(["closed", "draft"] as const)("refuses to record for a %s job", async (status) => {
    await consent();
    await db.setJobStatus(interview.agencyId, interview.job.id, status);
    expect(await service.startRecording(interview.token, "video/webm")).toMatchObject({ status: 409 });
  });

  it("refuses to record when the interview is over", async () => {
    await consent();
    await db.completeSession(interview.token, "completed");
    expect(await service.startRecording(interview.token, "video/webm")).toMatchObject({ status: 409 });
  });

  it("allows 4 parts for one attempt", async () => {
    await consent();
    for (let part = 1; part <= 4; part++) {
      expect(await service.startRecording(interview.token, "video/webm")).toHaveProperty("recording_id");
    }
    expect((await replay.listRecordings({ sessionId: interview.sessionId })).map((r) => r.part)).toEqual([1, 2, 3, 4]);
    expect(await service.startRecording(interview.token, "video/webm")).toMatchObject({ status: 409 });
  });
});

describe("beginRecording", () => {
  it("keeps the start given by the browser when it is close to the server time", async () => {
    const rec = await storedRecording(interview);
    const start = new Date(Date.now() - 20_000).toISOString();
    expect(await service.beginRecording(interview.token, rec.id, start)).toBe(true);
    expect((await replay.getRecording(rec.id))?.started_at).toBe(start);
  });

  it("uses the server time when the browser is wrong", async () => {
    const rec = await storedRecording(interview);
    await service.beginRecording(interview.token, rec.id, "2020-01-01T00:00:00.000Z");
    const saved = Date.parse((await replay.getRecording(rec.id))!.started_at!);
    expect(Math.abs(saved - Date.now())).toBeLessThan(2000);
  });

  it("does not move a start that is already known", async () => {
    const rec = await storedRecording(interview);
    const start = new Date(Date.now() - 20_000).toISOString();
    await service.beginRecording(interview.token, rec.id, start);
    expect(await service.beginRecording(interview.token, rec.id, new Date().toISOString())).toBe(false);
    expect((await replay.getRecording(rec.id))?.started_at).toBe(start);
  });
});

it("ignores a recording of another interview", async () => {
  const rec = await storedRecording(interview);
  const other = await startedInterview();
  expect(await service.beginRecording(other.token, rec.id, new Date().toISOString())).toBe(false);
  expect(await service.finishRecording(other.token, rec.id, false)).toBe(false);
  expect(await replay.getRecording(rec.id)).toMatchObject({ status: "recording", started_at: null });
});

it("finishes a recording once", async () => {
  const rec = await storedRecording(interview);
  expect(await service.finishRecording(interview.token, rec.id, true)).toBe(true);
  expect(await service.finishRecording(interview.token, rec.id, false)).toBe(false);
  expect(await replay.getRecording(rec.id)).toMatchObject({ status: "processing", incomplete: true });
});

describe("assembleRecording", () => {
  it("keeps only the assembled video", async () => {
    const rec = await storedRecording(interview, { status: "processing" });
    await uploadPieces(rec, [1, 2, 3, 4, 5, 6]);
    await service.assembleRecording(rec.id);
    const ready = (await replay.getRecording(rec.id))!;
    expect(ready).toMatchObject({ status: "ready", incomplete: false });
    expect(ready.duration_seconds).toBeGreaterThan(5.5);
    expect(ready.size_bytes).toBeGreaterThan(100_000);
    expect(await filesOf(rec)).toEqual(["video.webm"]);
  });

  it("plays up to a lost piece and says that the video is incomplete", async () => {
    const rec = await storedRecording(interview, { status: "processing" });
    await uploadPieces(rec, [1, 2, 4]);
    await service.assembleRecording(rec.id);
    const ready = (await replay.getRecording(rec.id))!;
    expect(ready).toMatchObject({ status: "ready", incomplete: true });
    expect(ready.duration_seconds).toBeLessThan(2.5);
    expect(await filesOf(rec)).toEqual(["video.webm"]);
  });

  it("fails without any piece", async () => {
    const rec = await storedRecording(interview, { status: "processing" });
    await service.assembleRecording(rec.id);
    expect((await replay.getRecording(rec.id))?.status).toBe("failed");
  });

  it("fails without a download when the pieces are larger than 200 MB", async () => {
    const { replayStorage } = await import("@/lib/recording/storage");
    const storage = replayStorage()!;
    const rec = await storedRecording(interview, { status: "processing" });
    await uploadPieces(rec, [1, 2]);
    const list = vi.spyOn(storage, "list").mockImplementationOnce(async (prefix) => [
      { key: `${prefix}parts/0001`, size: 201 * 1024 * 1024, modified: new Date() },
      { key: `${prefix}parts/0002`, size: 1, modified: new Date() },
    ]);
    const get = vi.spyOn(storage, "get");
    await service.assembleRecording(rec.id);
    expect(get).not.toHaveBeenCalled();
    list.mockRestore();
    get.mockRestore();
    expect((await replay.getRecording(rec.id))?.status).toBe("failed");
    expect(await filesOf(rec)).toEqual([]);
  });

  it("keeps the video when two runs assemble it at the same time", async () => {
    const rec = await storedRecording(interview, { status: "processing" });
    await uploadPieces(rec, [1, 2, 3]);
    await Promise.allSettled([service.assembleRecording(rec.id), service.assembleRecording(rec.id)]);
    expect((await replay.getRecording(rec.id))?.status).toBe("ready");
    expect(await filesOf(rec)).toEqual(["video.webm"]);
  });

  it("keeps the video when a late run finds the pieces already removed", async () => {
    const rec = await storedRecording(interview, { status: "processing" });
    await uploadPieces(rec, [1, 2, 3]);
    const { replayStorage } = await import("@/lib/recording/storage");
    const storage = replayStorage()!;
    const list = storage.list.bind(storage);
    const spy = vi.spyOn(storage, "list").mockImplementationOnce(async (prefix) => {
      await service.assembleRecording(rec.id);
      return list(prefix);
    });
    await service.assembleRecording(rec.id);
    spy.mockRestore();
    expect((await replay.getRecording(rec.id))?.status).toBe("ready");
    expect(await filesOf(rec)).toEqual(["video.webm"]);
  });

  it("stays in processing when the storage is down, so that the daily job retries", async () => {
    const { replayStorage } = await import("@/lib/recording/storage");
    const rec = await storedRecording(interview, { status: "processing" });
    await uploadPieces(rec, [1, 2]);
    const get = vi.spyOn(replayStorage()!, "get").mockRejectedValueOnce(new Error("storage down"));
    await expect(service.assembleRecording(rec.id)).rejects.toThrow("storage down");
    get.mockRestore();
    expect((await replay.getRecording(rec.id))?.status).toBe("processing");
    expect(await filesOf(rec)).toHaveLength(2);
  });
});
