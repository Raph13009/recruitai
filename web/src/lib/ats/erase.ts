import "server-only";
import { deleteSession, usingSupabase } from "@/lib/db";
import {
  candidatesAvailable, deleteCandidate, knownCvFiles, listApplications, listCandidatesToErase, listCvs,
  listOldSessionsWithoutRecord, listSessionsOfApplications, listSessionsWithoutRecord, startErasing,
} from "@/lib/db/ats";
import type { Candidate } from "@/lib/db/ats/types";
import { listRecordings } from "@/lib/db/replay";
import { purgeSessionRecordings } from "@/lib/recording/lifecycle";
import { candidateFilesPrefix, CVS_PREFIX, replayStorage } from "@/lib/recording/storage";

export const RETENTION_YEARS = 2;
const PER_RUN = 200;
const HOUR_MS = 3_600_000;

/** Throws when a video is still there. */
async function deleteVideos(sessionId: string): Promise<void> {
  await purgeSessionRecordings(sessionId, "session_deleted");
  if ((await listRecordings({ sessionId })).some((r) => r.status !== "deleted")) {
    throw new Error("Some videos could not be deleted");
  }
}

async function deleteCvFiles(candidate: Candidate): Promise<void> {
  const { agency_id: agencyId, id } = candidate;
  const known = (await listCvs(agencyId, [id])).flatMap((cv) => cv.file_key ?? []);
  const storage = replayStorage();
  if (!storage) {
    if (known.length) throw new Error("no storage configured");
    return;
  }
  const stored = (await storage.list(candidateFilesPrefix(agencyId, id))).map((o) => o.key);
  await storage.remove([...new Set([...known, ...stored])]);
}

/** The files first, then every interview of the person, with those created before candidates had a record. */
async function eraseContent(candidate: Candidate): Promise<void> {
  const { agency_id: agencyId, id, email } = candidate;
  const applications = await listApplications(agencyId, { candidateIds: [id] });
  const [linked, older] = await Promise.all([
    listSessionsOfApplications(agencyId, applications.map((a) => a.id)),
    email ? listSessionsWithoutRecord(agencyId, email) : [],
  ]);
  const sessions = [...linked, ...older];
  for (const session of sessions) await deleteVideos(session.id);
  await deleteCvFiles(candidate);
  for (const session of sessions) await deleteSession(agencyId, session.id);
}

/**
 * Erases a person: the record is marked, then emptied, then deleted. Throws when something is left. The record is
 * then still there with its mark, and the daily job tries again. With `before`, a person who was in contact since
 * is kept.
 */
export async function eraseCandidateData(agencyId: string, candidateId: string, before?: string): Promise<boolean> {
  const candidate = await startErasing(agencyId, candidateId, before);
  if (!candidate) return false;
  await eraseContent(candidate);
  // Emptying takes time: again for what was being added when the mark was set (see isKept).
  await eraseContent(candidate);
  return deleteCandidate(agencyId, candidateId);
}

/** The private database has no candidates, and the demo store of a production server is empty at each start. */
const hasRecords = () => candidatesAvailable() && (process.env.NODE_ENV !== "production" || usingSupabase());

const retentionLimit = (now: Date) => {
  const limit = new Date(now);
  limit.setUTCFullYear(limit.getUTCFullYear() - RETENTION_YEARS);
  return limit.toISOString();
};

/** One failure does not stop the others: it is tried again the next day. */
async function eraseEach<T extends { id: string }>(rows: T[], erase: (row: T) => Promise<boolean>) {
  const result = { erased: 0, failed: 0 };
  for (const row of rows) {
    try {
      if (await erase(row)) result.erased += 1;
    } catch (err) {
      result.failed += 1;
      console.error("[candidates] erasure will be retried", { id: row.id, err });
    }
  }
  return result;
}

/** Daily: erases the candidates without any contact for two years, and finishes the erasures that failed. */
export async function eraseOldCandidates(now = new Date()) {
  const before = retentionLimit(now);
  return eraseEach(hasRecords() ? await listCandidatesToErase(before, PER_RUN) : [], (c) =>
    eraseCandidateData(c.agency_id, c.id, before));
}

/** Daily: erases the interviews that belong to no candidate, two years after their last activity. */
export async function eraseOldInterviews(now = new Date()) {
  const old = hasRecords() ? await listOldSessionsWithoutRecord(retentionLimit(now), PER_RUN) : [];
  return eraseEach(old, async (session) => {
    await deleteVideos(session.id);
    return deleteSession(session.agency_id, session.id);
  });
}

/** Daily: deletes the CV files without a record. Recent files are kept: their import may still be running. */
export async function removeUnknownCvFiles(now = Date.now()) {
  const storage = replayStorage();
  if (!storage || !hasRecords()) return { erased: 0 };
  const old = (await storage.list(CVS_PREFIX)).filter((o) => now - o.modified.getTime() > HOUR_MS).map((o) => o.key);
  const known = await knownCvFiles(old);
  const unknown = old.filter((key) => !known.has(key));
  if (unknown.length) await storage.remove(unknown);
  return { erased: unknown.length };
}
