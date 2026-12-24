import "server-only";
import { candidateLabel } from "@/lib/ats/candidates";
import { interviewOrigin, interviewUrl } from "@/lib/ats/links";
import { matchView } from "@/lib/ats/match-service";
import { linkState } from "@/lib/ats/stages";
import type { BoardCard, CandidateFile, CandidateView, LinkView } from "@/lib/ats/views";
import { getJob, listJobs } from "@/lib/db";
import {
  getCandidate, listApplications, listCandidates, listCvs, listSessionsOfApplications,
} from "@/lib/db/ats";
import type { Application, Candidate } from "@/lib/db/ats/types";
import type { InterviewSession, Job } from "@/lib/db/types";

const SPONTANEOUS = "Candidatures spontanées";

const candidateView = (c: Candidate): CandidateView => ({
  id: c.id, email: c.email, phone: c.phone, civility: c.civility, first_name: c.first_name, last_name: c.last_name,
  label: candidateLabel(c), archived: c.archived_at !== null, lastContactAt: c.last_contact_at,
});

const linkView = (session: InterviewSession, origin: string): LinkView => ({
  sessionId: session.id,
  url: interviewUrl(origin, session.token),
  state: linkState(session),
  status: session.status,
  endedEarly: session.end_reason === "left",
  createdAt: session.created_at,
  expiresAt: session.expires_at,
  attemptsUsed: session.attempts_used,
  maxAttempts: session.max_attempts,
});

/** The rows arrive newest first, and stay in this order. */
function groupBy<T>(rows: T[], key: (row: T) => string | null): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const k = key(row);
    if (k) groups.set(k, [...(groups.get(k) ?? []), row]);
  }
  return groups;
}

/** The title that the job has today, or had when it was deleted. */
const titleOf = (application: Application, job: Job | undefined) => job?.title ?? application.job_title ?? SPONTANEOUS;

/** Cards of a job, or of the spontaneous applications. Archived candidates are left out. */
export async function loadBoard(agencyId: string, jobId: string | null): Promise<BoardCard[]> {
  const [job, applications] = await Promise.all([
    jobId ? getJob(agencyId, jobId) : null,
    listApplications(agencyId, jobId ? { jobId } : { spontaneous: true }),
  ]);
  if (!applications.length) return [];
  const candidateIds = applications.map((a) => a.candidate_id);
  const [candidates, cvs, sessions, origin] = await Promise.all([
    listCandidates(agencyId, { archived: false, ids: candidateIds }),
    listCvs(agencyId, candidateIds),
    listSessionsOfApplications(agencyId, applications.map((a) => a.id)),
    interviewOrigin(),
  ]);
  const candidateById = new Map(candidates.map((c) => [c.id, c]));
  const cvsOf = groupBy(cvs, (cv) => cv.candidate_id);
  const sessionsOf = groupBy(sessions, (s) => s.application_id);

  return applications.flatMap((application) => {
    const candidate = candidateById.get(application.candidate_id);
    if (!candidate) return [];
    const newest = sessionsOf.get(application.id)?.[0];
    return [{
      applicationId: application.id,
      stage: application.stage,
      createdAt: application.created_at,
      candidate: candidateView(candidate),
      match: matchView(application, cvsOf.get(candidate.id)?.[0], job),
      link: newest ? linkView(newest, origin) : null,
    }];
  });
}

export async function loadCandidates(
  agencyId: string, options: { archived: boolean },
): Promise<(CandidateView & { hasCv: boolean; jobs: string[] })[]> {
  const candidates = await listCandidates(agencyId, { archived: options.archived });
  const ids = candidates.map((c) => c.id);
  const [cvs, applications, jobs] = await Promise.all([
    listCvs(agencyId, ids), listApplications(agencyId, { candidateIds: ids }), listJobs(agencyId),
  ]);
  const jobById = new Map(jobs.map((job) => [job.id, job]));
  const withCv = new Set(cvs.map((cv) => cv.candidate_id));
  const applicationsOf = groupBy(applications, (a) => a.candidate_id);
  return candidates.map((candidate) => ({
    ...candidateView(candidate),
    hasCv: withCv.has(candidate.id),
    jobs: (applicationsOf.get(candidate.id) ?? [])
      .filter((a) => a.job_id || a.job_title)
      .map((a) => titleOf(a, jobById.get(a.job_id ?? ""))),
  }));
}

export async function loadCandidateFile(agencyId: string, candidateId: string): Promise<CandidateFile | null> {
  const candidate = await getCandidate(agencyId, candidateId);
  if (!candidate) return null;
  const [[cv], applications, jobs, origin] = await Promise.all([
    listCvs(agencyId, [candidateId]), listApplications(agencyId, { candidateIds: [candidateId] }), listJobs(agencyId),
    interviewOrigin(),
  ]);
  const jobById = new Map(jobs.map((job) => [job.id, job]));
  const sessionsOf = groupBy(
    await listSessionsOfApplications(agencyId, applications.map((a) => a.id)), (s) => s.application_id,
  );
  return {
    candidate: candidateView(candidate),
    cv: cv
      ? { id: cv.id, filename: cv.filename, hasFile: cv.file_key !== null, addedAt: cv.created_at, profile: cv.profile }
      : null,
    applications: applications.map((application) => {
      const job = jobById.get(application.job_id ?? "");
      return {
        applicationId: application.id,
        jobId: application.job_id,
        jobTitle: titleOf(application, job),
        jobOpen: job?.status === "open",
        stage: application.stage,
        match: matchView(application, cv, job),
        links: (sessionsOf.get(application.id) ?? []).map((s) => linkView(s, origin)),
      };
    }),
  };
}
