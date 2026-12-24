import "server-only";
import { randomUUID } from "node:crypto";
import { CLOSED_LINK, isClosedLink } from "@/lib/ats/links";
import { getSessionByToken, getSessionContext } from "@/lib/db";
import { createRecording, getRecording, listConsents, listRecordings, updateRecording } from "@/lib/db/replay";
import type { InterviewRecording, RecordingMime } from "@/lib/db/types";
import { assembleVideo, contiguousPieces } from "@/lib/recording/assemble";
import { RETENTION_DAYS, currentAttempt, recordingAvailable } from "@/lib/recording/policy";
import { pieceKey, recordingPrefix, replayStorage, videoKey } from "@/lib/recording/storage";

export { CONSENT_TEXT_VERSION, currentAttempt, recordingAvailable } from "@/lib/recording/policy";

const DAY_MS = 86_400_000;
const PIECES_PER_PART = 120;
const PARTS_PER_ATTEMPT = 4;
const UPLOAD_LINK_SECONDS = 30 * 60;
const CLOCK_TOLERANCE_MS = 60_000;
const MAX_BYTES = 200 * 1024 * 1024;

export type StartedRecording = { recording_id: string; urls: string[]; server_now: string };

/** Opens a new part and returns its upload links, if the candidate accepted for this attempt. */
export async function startRecording(
  token: string,
  mime: RecordingMime,
): Promise<StartedRecording | { error: string; status: number }> {
  const ctx = await getSessionContext(token);
  if (!ctx) return { error: "Lien d'entretien invalide.", status: 404 };
  const { session, job } = ctx;
  if (isClosedLink(session)) return { error: CLOSED_LINK, status: 410 };
  const storage = replayStorage();
  if (!storage || !recordingAvailable(job)) return { error: "Enregistrement indisponible.", status: 409 };
  if (session.status !== "in_progress") return { error: "Aucun entretien en cours.", status: 409 };

  const attempt = currentAttempt(session);
  const consent = (await listConsents(session.id)).find((c) => c.attempt_number === attempt);
  if (!consent?.accepted || !consent.camera) return { error: "Enregistrement non accepté.", status: 403 };

  const parts = (await listRecordings({ sessionId: session.id })).filter((r) => r.attempt_number === attempt);
  if (parts.length >= PARTS_PER_ATTEMPT) return { error: "Trop de reprises de l'enregistrement.", status: 409 };

  const now = Date.now();
  const recording = await createRecording({
    id: randomUUID(), agency_id: session.agency_id, session_id: session.id, job_id: job.id,
    attempt_number: attempt, part: parts.length + 1, status: "recording", mime_type: mime, incomplete: false,
    size_bytes: null, duration_seconds: null, started_at: null,
    created_at: new Date(now).toISOString(), expires_at: new Date(now + RETENTION_DAYS * DAY_MS).toISOString(),
    deleted_at: null, deletion_reason: null,
  });
  const urls = await Promise.all(
    Array.from({ length: PIECES_PER_PART }, (_, i) =>
      storage.uploadUrl(pieceKey(recording, i + 1), mime, UPLOAD_LINK_SECONDS)),
  );
  return { recording_id: recording.id, urls, server_now: new Date().toISOString() };
}

async function ownRecording(token: string, id: string): Promise<InterviewRecording | null> {
  const [session, recording] = await Promise.all([getSessionByToken(token), getRecording(id)]);
  // Not after a cancellation. After the expiry, the call that was running still ends normally.
  return session && !session.revoked_at && recording?.session_id === session.id ? recording : null;
}

/** Notes when the first image was recorded. Returns false when there is nothing to note. */
export async function beginRecording(token: string, id: string, startedAt: string): Promise<boolean> {
  const recording = await ownRecording(token, id);
  if (!recording || recording.started_at) return false;
  const now = Date.now();
  const given = Date.parse(startedAt);
  const start = Math.abs(given - now) <= CLOCK_TOLERANCE_MS ? given : now;
  return Boolean(await updateRecording(id, { started_at: new Date(start).toISOString() }, ["recording"]));
}

/** Closes the part. Returns true when its pieces must now be assembled. */
export async function finishRecording(token: string, id: string, incomplete: boolean): Promise<boolean> {
  if (!(await ownRecording(token, id))) return false;
  return Boolean(await updateRecording(id, { status: "processing", incomplete }, ["recording"]));
}

/** Turns the pieces into one video. Throws, and stays in `processing`, when the storage is unavailable. */
export async function assembleRecording(id: string): Promise<void> {
  const recording = await getRecording(id);
  const storage = replayStorage();
  if (!storage || recording?.status !== "processing") return;

  const prefix = recordingPrefix(recording);
  const removeAll = async () => storage.remove((await storage.list(prefix)).map((o) => o.key));
  /** Another run can finish the video first. Its file stays, unless the recording is gone. */
  const removeUnlessReady = async () => {
    if ((await getRecording(id))?.status !== "ready") await removeAll();
  };

  const stored = (await storage.list(`${prefix}parts/`)).filter((o) => o.size > 0);
  const { keys, gap } = contiguousPieces(stored.map((o) => o.key));
  const tooLarge = stored.reduce((sum, o) => sum + o.size, 0) > MAX_BYTES;

  let video: Awaited<ReturnType<typeof assembleVideo>> | null = null;
  if (keys.length && !tooLarge) {
    const pieces: Uint8Array[] = [];
    for (const key of keys) pieces.push(await storage.get(key));
    video = await assembleVideo(pieces, recording.mime_type).catch((err) => {
      console.error("[recordings] assembly failed", { id, err });
      return null;
    });
  }
  // The pieces can be missing because another run already used them.
  if ((await getRecording(id))?.status !== "processing") return removeUnlessReady();
  if (!video) {
    await updateRecording(id, { status: "failed" }, ["processing"]);
    return removeUnlessReady();
  }

  await storage.put(videoKey(recording), video.bytes, recording.mime_type);
  const ready = await updateRecording(
    id,
    {
      status: "ready", incomplete: recording.incomplete || gap,
      size_bytes: video.bytes.length, duration_seconds: video.durationSeconds,
    },
    ["processing"],
  );
  // Someone deleted the recording in the meantime: the video must not come back.
  if (!ready) return removeUnlessReady();
  await storage.remove(stored.map((o) => o.key));
}
