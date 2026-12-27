import "server-only";
import { candidateLabel } from "@/lib/ats/candidates";
import { interviewPreview } from "@/lib/ats/interview-preview";
import { interviewOrigin, interviewUrl } from "@/lib/ats/links";
import { matchView } from "@/lib/ats/match-service";
import { linkState } from "@/lib/ats/stages";
import type { BoardCard, CandidateFile, CandidateView, LinkView } from "@/lib/ats/views";
import { getTranscript, listJobs, listReports } from "@/lib/db";
import { listReviews } from "@/lib/db/replay";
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
  preview: null,
});

/** The latest attempt, so the file can show a short reading of the interview. */
async function withPreview(link: LinkView, session: InterviewSession): Promise<LinkView> {
  if (session.status === "created") return link;
  const [reports, transcript, reviews] = await Promise.all([
    listReports(session.id),
    getTranscript(session.id),
    listReviews(session.id),
  ]);
  const report = reports.at(-1) ?? null;
  const review = reviews.find((item) => item.attempt_number === (report?.attempt_number ?? 1))?.criteria;
  return {
    ...link,
    preview: interviewPreview({ status: session.status, report, transcript, review }),
  };
}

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

/** Cards of a job, of every job, or of the spontaneous applications. Archived candidates are left out. */
export async function loadBoard(agencyId: string, jobId: string | null | "all"): Promise<BoardCard[]> {
  const applications = jobId === "all"
    ? await listApplications(agencyId, {
        candidateIds: (await listCandidates(agencyId, { archived: false })).map((candidate) => candidate.id),
      })
    : await listApplications(agencyId, jobId ? { jobId } : { spontaneous: true });
  if (!applications.length) return [];
  const candidateIds = applications.map((a) => a.candidate_id);
  const [candidates, cvs, sessions, origin, jobs] = await Promise.all([
    listCandidates(agencyId, { archived: false, ids: candidateIds }),
    listCvs(agencyId, candidateIds),
    listSessionsOfApplications(agencyId, applications.map((a) => a.id)),
    interviewOrigin(),
    listJobs(agencyId),
  ]);
  const candidateById = new Map(candidates.map((c) => [c.id, c]));
  const jobById = new Map(jobs.map((job) => [job.id, job]));
  const cvsOf = groupBy(cvs, (cv) => cv.candidate_id);
  const sessionsOf = groupBy(sessions, (s) => s.application_id);

  const cards = await Promise.all(applications.map(async (application) => {
    const candidate = candidateById.get(application.candidate_id);
    if (!candidate) return null;
    const job = application.job_id ? jobById.get(application.job_id) : undefined;
    const newest = sessionsOf.get(application.id)?.[0];
    return {
      applicationId: application.id,
      jobId: application.job_id,
      jobTitle: titleOf(application, job),
      jobOpen: job?.status === "open",
      stage: application.stage,
      createdAt: application.created_at,
      candidate: candidateView(candidate),
      match: matchView(application, cvsOf.get(candidate.id)?.[0], job ?? null),
      link: newest ? await withPreview(linkView(newest, origin), newest) : null,
    };
  }));
  return cards.filter((card) => card !== null);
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
    applications: await Promise.all(applications.map(async (application) => {
      const job = jobById.get(application.job_id ?? "");
      return {
        applicationId: application.id,
        jobId: application.job_id,
        jobTitle: titleOf(application, job),
        jobOpen: job?.status === "open",
        stage: application.stage,
        match: matchView(application, cv, job),
        links: await Promise.all(
          (sessionsOf.get(application.id) ?? []).map((session) => withPreview(linkView(session, origin), session)),
        ),
      };
    })),
  };
}
