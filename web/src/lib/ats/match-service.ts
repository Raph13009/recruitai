import "server-only";
import { after } from "next/server";
import {
  anonymousProfile, buildMatchPrompt, MATCH_RESPONSE_SCHEMA, validateMatch,
} from "@/lib/ats/match";
import type { MatchView } from "@/lib/ats/views";
import { getJob } from "@/lib/db";
import { getApplication, getCandidate, listCvs, updateApplication } from "@/lib/db/ats";
import type { Application, CandidateCv, CvMatch } from "@/lib/db/ats/types";
import type { Job } from "@/lib/db/types";
import { generateGeminiJson } from "@/lib/gemini/generate";
import { rateLimit } from "@/lib/rate-limit";

/** Longer than any function may run (300 s): after that, the computation is dead and says so. */
const MATCH_TIMEOUT_MS = 6 * 60_000;

/** As many as the CVs that an agency may import: an import within the limit always gets its match. */
const MATCHES_PER_WINDOW = 200;
const WINDOW_MS = 10 * 60_000;

export const isMatchRunning = (application: Application, now = Date.now()) =>
  application.match_started_at !== null && now - Date.parse(application.match_started_at) < MATCH_TIMEOUT_MS;

const sameTime = (a: string, b: string) => Date.parse(a) === Date.parse(b);

/** What the screens show. `cv` is the latest CV of the candidate. */
export function matchView(
  application: Application, cv: Pick<CandidateCv, "id"> | null | undefined, job: Job | null | undefined,
): MatchView {
  if (!application.job_id || !job) return { state: "no_job" };
  if (!cv) return { state: "no_cv" };
  if (isMatchRunning(application)) return { state: "pending" };
  const { match } = application;
  if (!match) return { state: "failed" };
  return { state: "ready", match, stale: match.cv_id !== cv.id || !sameTime(match.job_updated_at, job.updated_at) };
}

/** Compares the CV with the job sheet and saves the result. Never throws: a failure shows as « failed ». */
async function computeMatch({ agency_id: agencyId, id }: Application, startedAt: string): Promise<void> {
  /** A later request replaces this one: only the latest may write. */
  const isLatest = async () => {
    const started = (await getApplication(agencyId, id))?.match_started_at;
    return Boolean(started && sameTime(started, startedAt));
  };
  try {
    let match: CvMatch | null = null;
    try {
      match = await freshMatch(agencyId, id);
    } catch (err) {
      console.error("[match] failed", { id, err });
    }
    if (await isLatest()) await updateApplication(agencyId, id, { match_started_at: null, ...(match && { match }) });
  } catch (err) {
    console.error("[match] result not saved", { id, err });
  }
}

async function freshMatch(agencyId: string, applicationId: string): Promise<CvMatch | null> {
  const application = await getApplication(agencyId, applicationId);
  if (!application?.job_id) return null;
  const [job, candidate, [cv]] = await Promise.all([
    getJob(agencyId, application.job_id),
    getCandidate(agencyId, application.candidate_id),
    listCvs(agencyId, [application.candidate_id]),
  ]);
  if (!job || !candidate || candidate.erasing_at || !cv) return null;
  const profile = anonymousProfile(cv.profile, candidate, cv);
  const answer = await generateGeminiJson({
    instruction: buildMatchPrompt(job.facts, profile), schema: MATCH_RESPONSE_SCHEMA, temperature: 0,
  });
  return validateMatch(JSON.parse(answer), profile, { cv_id: cv.id, job_updated_at: job.updated_at });
}

/**
 * Computes the matches after the response, so that the recruiter does not wait. Applications without a job, and
 * candidates without a CV, have nothing to compare. Returns false when the agency asked for too many matches: those
 * left out keep their old result, or show as « failed », and can be asked again later.
 */
export async function requestMatches(agencyId: string, applications: Application[]): Promise<boolean> {
  const withJob = applications.filter((a) => a.job_id);
  const withCv = new Set((await listCvs(agencyId, withJob.map((a) => a.candidate_id))).map((cv) => cv.candidate_id));
  const wanted = withJob.filter((a) => withCv.has(a.candidate_id));
  const allowed = wanted.filter(() => rateLimit(`match:${agencyId}`, MATCHES_PER_WINDOW, WINDOW_MS));
  const started = await Promise.all(
    allowed.map(async (application) => {
      const startedAt = new Date().toISOString();
      const saved = await updateApplication(agencyId, application.id, { match_started_at: startedAt });
      return saved ? [{ application, startedAt }] : [];
    }),
  );
  const matches = started.flat();
  if (matches.length) after(() => Promise.all(matches.map((m) => computeMatch(m.application, m.startedAt))));
  return allowed.length === wanted.length;
}

/** For an application that a person just created or found again: a match that exists is kept, even an old one. */
export async function requestMissingMatch(application: Application): Promise<void> {
  if (!application.match && !isMatchRunning(application)) await requestMatches(application.agency_id, [application]);
}
