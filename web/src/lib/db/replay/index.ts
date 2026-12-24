// Data access for the interview replay. Selects the same store as "@/lib/db".
import "server-only";
import { usingPostgres, usingSupabase } from "@/lib/db";
import { mockReplay } from "@/lib/db/replay/mock";
import { postgresReplay } from "@/lib/db/replay/postgres";
import { supabaseReplay } from "@/lib/db/replay/supabase";
import type { ReplayStore } from "@/lib/db/replay/types";

export type { RecordingFilter, ReplayStore, ReviewedAttempt } from "@/lib/db/replay/types";

const store = (): ReplayStore => {
  if (usingPostgres()) return postgresReplay;
  if (usingSupabase()) return supabaseReplay;
  return mockReplay;
};

export const saveConsent: ReplayStore["saveConsent"] = (...a) => store().saveConsent(...a);
export const listConsents: ReplayStore["listConsents"] = (...a) => store().listConsents(...a);
export const createRecording: ReplayStore["createRecording"] = (...a) => store().createRecording(...a);
export const getRecording: ReplayStore["getRecording"] = (...a) => store().getRecording(...a);
export const listRecordings: ReplayStore["listRecordings"] = (...a) => store().listRecordings(...a);
export const updateRecording: ReplayStore["updateRecording"] = (...a) => store().updateRecording(...a);
export const liveRecordingIds: ReplayStore["liveRecordingIds"] = (...a) => store().liveRecordingIds(...a);
export const linkConversation: ReplayStore["linkConversation"] = (...a) => store().linkConversation(...a);
export const getConversation: ReplayStore["getConversation"] = (...a) => store().getConversation(...a);
export const listConversations: ReplayStore["listConversations"] = (...a) => store().listConversations(...a);
export const markTranscriptReceived: ReplayStore["markTranscriptReceived"] = (...a) =>
  store().markTranscriptReceived(...a);
export const replaceAttemptTurns: ReplayStore["replaceAttemptTurns"] = (...a) => store().replaceAttemptTurns(...a);
export const updateReport: ReplayStore["updateReport"] = (...a) => store().updateReport(...a);
export const listReviews: ReplayStore["listReviews"] = (...a) => store().listReviews(...a);
export const setReviewLevel: ReplayStore["setReviewLevel"] = (...a) => store().setReviewLevel(...a);
export const saveNotes: ReplayStore["saveNotes"] = (...a) => store().saveNotes(...a);
