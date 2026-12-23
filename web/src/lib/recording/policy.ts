import type { InterviewSession, Job } from "@/lib/db/types";
import { env } from "@/lib/env";

/** Version of the consent text shown to the candidate. Change it with the text. */
export const CONSENT_TEXT_VERSION = "2026-12-23";

export const RETENTION_DAYS = 60;

/** The try that is running, or the next one. */
export const currentAttempt = (s: Pick<InterviewSession, "max_attempts" | "attempts_used">) =>
  Math.min(s.max_attempts, Math.max(1, s.attempts_used + 1));

/** Only an open job may keep videos, and only where they can be stored. */
export const recordingAvailable = (job: Pick<Job, "status">) =>
  job.status === "open" && (Boolean(env.replayStorage()) || !env.isProduction());
