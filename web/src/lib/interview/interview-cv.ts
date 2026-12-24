import "server-only";
import { anonymousProfile } from "@/lib/ats/match";
import { candidatesAvailable, getApplication, getCandidate, listCvs } from "@/lib/db/ats";
import type { CvProfile } from "@/lib/db/ats/types";
import type { InterviewSession, Report, TranscriptTurn } from "@/lib/db/types";

/** The last words, or the report when it is older: a transcript received later only has the time of its reception. */
const timeOfInterview = (report: Report, turns: TranscriptTurn[]): number => {
  const last = turns.at(-1);
  return Math.min(Date.parse(report.created_at), last ? Date.parse(last.started_at ?? last.created_at) : Infinity);
};

/**
 * The latest CV that existed at the time of the interview, without the names. null when there is none, or when it
 * cannot be read: the CV is a complement, the analysis never waits for it.
 */
export async function cvOfInterview(
  session: InterviewSession, report: Report, turns: TranscriptTurn[],
): Promise<CvProfile | null> {
  const { agency_id, application_id } = session;
  if (!application_id || !candidatesAvailable()) return null;
  try {
    const application = await getApplication(agency_id, application_id);
    if (!application) return null;
    const [candidate, cvs] = await Promise.all([
      getCandidate(agency_id, application.candidate_id), listCvs(agency_id, [application.candidate_id]),
    ]);
    const time = timeOfInterview(report, turns);
    const cv = cvs.find((c) => Date.parse(c.created_at) <= time);
    if (!candidate || candidate.erasing_at || !cv) return null;
    const greeted = { first_name: session.candidate_first_name, last_name: session.candidate_last_name };
    return anonymousProfile(cv.profile, candidate, cv, greeted);
  } catch (err) {
    console.error("[analysis] CV not read, the interview is analyzed without it", { session: session.id, err });
    return null;
  }
}
