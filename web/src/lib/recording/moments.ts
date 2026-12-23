import type { InterviewRecording, RecordingConsent, TranscriptTurn } from "@/lib/db/types";

const DAY_MS = 86_400_000;
const LEAD_SECONDS = 2;
const CHARACTERS_PER_SECOND = 15;
const LONGEST_ESTIMATE_SECONDS = 30;

/** A position in one video. */
export interface Moment {
  recordingId: string;
  seconds: number;
}

export type ReplayState = "ready" | "processing" | "refused" | "no_camera" | "deleted" | "failed" | "none";

/** Without an exact time, a turn is saved at its end: its length gives its start. */
function startOf(turn: TranscriptTurn): number {
  if (turn.started_at) return Date.parse(turn.started_at);
  const spoken = Math.min(LONGEST_ESTIMATE_SECONDS, turn.text.length / CHARACTERS_PER_SECOND);
  return Date.parse(turn.created_at) - spoken * 1000;
}

/** Where to play a turn, or null when no video contains it. */
export function momentFor(turn: TranscriptTurn, recordings: InterviewRecording[]): Moment | null {
  const start = startOf(turn);
  for (const recording of recordings) {
    if (recording.status !== "ready") continue;
    const offset = (start - Date.parse(recording.started_at ?? recording.created_at)) / 1000;
    if (offset < 0 || offset > (recording.duration_seconds ?? 0)) continue;
    return { recordingId: recording.id, seconds: Math.max(0, offset - LEAD_SECONDS) };
  }
  return null;
}

/** True until the date of deletion, even when the daily job is late. */
export const isPlayable = (recording: InterviewRecording, now = new Date()) =>
  recording.status === "ready" && Date.parse(recording.expires_at) > now.getTime();

/** What the recruiter can expect from the video of one attempt. */
export function replayState(
  consent: RecordingConsent | null,
  recordings: InterviewRecording[],
  now = new Date(),
): ReplayState {
  if (consent && !consent.accepted) return "refused";
  if (recordings.some((r) => isPlayable(r, now))) return "ready";
  const expired = (r: InterviewRecording) => Date.parse(r.expires_at) <= now.getTime();
  if (recordings.some((r) => ["recording", "processing"].includes(r.status) && !expired(r))) return "processing";
  if (recordings.some((r) => ["deleted", "deleting"].includes(r.status) || expired(r))) return "deleted";
  if (recordings.length) return "failed";
  if (!consent) return "none";
  return consent.camera ? "failed" : "no_camera";
}

/** Days before the deletion, rounded up. */
export const daysLeft = (expiresAt: string, now = new Date()) =>
  Math.max(0, Math.ceil((Date.parse(expiresAt) - now.getTime()) / DAY_MS));
