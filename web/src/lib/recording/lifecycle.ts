import "server-only";
import { getJob, usingPostgres, usingSupabase } from "@/lib/db";
import { listRecordings, liveRecordingIds, updateRecording } from "@/lib/db/replay";
import type { DeletionReason, InterviewRecording, RecordingStatus } from "@/lib/db/types";
import { assembleRecording } from "@/lib/recording/service";
import { VIDEOS_PREFIX, recordingPrefix, replayStorage } from "@/lib/recording/storage";

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
const ASSEMBLIES_PER_RUN = 10;

const KEPT: RecordingStatus[] = ["recording", "processing", "ready", "failed"];
const NOT_DELETED: RecordingStatus[] = [...KEPT, "deleting"];

/** Deletes the files of a recording. Returns false when the storage failed: the daily job then retries. */
export async function purgeRecording(recording: InterviewRecording, reason: DeletionReason): Promise<boolean> {
  const { id } = recording;
  if (!(await updateRecording(id, { status: "deleting", deletion_reason: reason }, NOT_DELETED))) return true;
  try {
    const storage = replayStorage();
    if (!storage) throw new Error("no storage configured");
    const files = await storage.list(recordingPrefix(recording));
    await storage.remove(files.map((o) => o.key));
  } catch (err) {
    console.error("[recordings] deletion will be retried", { id, err });
    return false;
  }
  await updateRecording(id, { status: "deleted", deleted_at: new Date().toISOString() }, ["deleting"]);
  return true;
}

async function purgeAll(recordings: InterviewRecording[], reason: DeletionReason): Promise<number> {
  let purged = 0;
  for (const recording of recordings) {
    if (recording.status !== "deleted" && (await purgeRecording(recording, reason))) purged += 1;
  }
  return purged;
}

const ofJob = async (agencyId: string, jobId: string) =>
  (await listRecordings({ jobId })).filter((r) => r.agency_id === agencyId);

/** Deletes every video of a job. Returns how many recordings are gone. */
export const purgeJobRecordings = async (agencyId: string, jobId: string) =>
  purgeAll(await ofJob(agencyId, jobId), "job_closed");

/** Deletes every video of an interview, or of one of its attempts. */
export const purgeSessionRecordings = async (sessionId: string, reason: DeletionReason, attempt?: number) =>
  purgeAll(
    (await listRecordings({ sessionId })).filter((r) => attempt == null || r.attempt_number === attempt),
    reason,
  );

/** Videos that closing the job would delete. */
export const countJobVideos = async (agencyId: string, jobId: string) =>
  (await ofJob(agencyId, jobId)).filter((r) => ["recording", "processing", "ready"].includes(r.status)).length;

/** Files without a live recording. Recent files are kept: their upload may still be running. */
async function removeOrphans(now: number): Promise<number> {
  const storage = replayStorage();
  if (!storage) return 0;
  const old = (await storage.list(VIDEOS_PREFIX)).filter((o) => now - o.modified.getTime() > HOUR_MS);
  const recordingId = (key: string) => key.split("/")[3] ?? "";
  const live = await liveRecordingIds([...new Set(old.map((o) => recordingId(o.key)))]);
  const orphans = old.filter((o) => !live.has(recordingId(o.key))).map((o) => o.key);
  if (orphans.length) await storage.remove(orphans);
  return orphans.length;
}

/** Daily cleanup. Throws, without deleting any unknown file, when the database is absent or does not answer. */
export async function runRecordingSweep(now = new Date()) {
  // The demo store is empty at each start: every video would look unknown.
  if (process.env.NODE_ENV === "production" && !usingPostgres() && !usingSupabase()) {
    throw new Error("no database configured");
  }
  const time = now.getTime();
  const result = { purged: 0, retried: 0, assembled: 0, orphans: 0, overdue: 0 };

  for (const r of await listRecordings({ statuses: ["deleting"] })) {
    if (await purgeRecording(r, r.deletion_reason ?? "expired")) result.retried += 1;
  }

  const closed = new Map<string, boolean>();
  const jobIsClosed = async (r: InterviewRecording) => {
    if (!closed.has(r.job_id)) closed.set(r.job_id, (await getJob(r.agency_id, r.job_id))?.status === "closed");
    return closed.get(r.job_id)!;
  };
  const abandoned: InterviewRecording[] = [];
  for (const r of await listRecordings({ statuses: KEPT })) {
    const reason = Date.parse(r.expires_at) <= time ? "expired" : (await jobIsClosed(r)) ? "job_closed" : null;
    if (reason) {
      if (await purgeRecording(r, reason)) result.purged += 1;
    } else if (["recording", "processing"].includes(r.status) && time - Date.parse(r.created_at) > HOUR_MS) {
      abandoned.push(r);
    }
  }

  abandoned.sort((a, b) => a.created_at.localeCompare(b.created_at));
  for (const r of abandoned.slice(0, ASSEMBLIES_PER_RUN)) {
    try {
      // The page never said that it had finished, so its last seconds are missing.
      await updateRecording(r.id, { status: "processing", incomplete: true }, ["recording"]);
      await assembleRecording(r.id);
      result.assembled += 1;
    } catch (err) {
      console.error("[recordings] assembly will be retried", { id: r.id, err });
    }
  }

  result.orphans = await removeOrphans(time);

  result.overdue = (await listRecordings({ statuses: NOT_DELETED }))
    .filter((r) => time - Date.parse(r.expires_at) > DAY_MS).length;
  if (result.overdue) console.error("[recordings] overdue videos", result.overdue);
  return result;
}
