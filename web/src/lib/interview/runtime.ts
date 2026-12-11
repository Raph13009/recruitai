import "server-only";
import type { InterviewerSettings } from "@/lib/db/types";
import { env } from "@/lib/env";
import { DEFAULT_PERSONA } from "@/lib/interview/prompt";
import {
  agencyFaceById,
  defaultAgencyTavusFaceId,
  isAgencyTavusFaceId,
} from "@/lib/tavus/faces-shared";

export type AgencyVisioRuntime = {
  /** Launch Tavus Full Pipeline for this interview. */
  useTavusFull: boolean;
  /** Curated agency face id (never invents IDs). */
  faceId: string | null;
  /** Spoken interviewer name (from settings / face). */
  persona: string;
  /** Settings asked for video but Tavus is not ready on this server. */
  videoRequested: boolean;
  tavusConfigured: boolean;
};

/**
 * Resolves how a candidate interview runs from agency settings.
 * Face comes from Réglages (agency catalog); prompt comes from the job pack separately.
 */
export function resolveAgencyVisioRuntime(interviewer: InterviewerSettings): AgencyVisioRuntime {
  const tavusConfigured = Boolean(env.tavusExperimental() && env.tavusApiKey());
  const videoRequested = interviewer.video_enabled !== false;

  const savedFaceOk = isAgencyTavusFaceId(interviewer.avatar_id);
  const faceId = savedFaceOk
    ? (interviewer.avatar_id as string)
    : videoRequested
      ? defaultAgencyTavusFaceId()
      : null;
  const face = agencyFaceById(faceId);
  const persona =
    (interviewer.persona_name || face?.name || DEFAULT_PERSONA).trim() || DEFAULT_PERSONA;

  return {
    useTavusFull: Boolean(tavusConfigured && videoRequested && faceId),
    faceId,
    persona,
    videoRequested,
    tavusConfigured,
  };
}
