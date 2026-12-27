// What happens to a candidate: applying to a job, receiving a link, finishing an interview.
import "server-only";
import { randomUUID } from "node:crypto";
import { expiryIn } from "@/lib/ats/expiry";
import { stageAfter } from "@/lib/ats/stages";
import { createSession, deleteSession, getJob, listSessions } from "@/lib/db";
import {
  candidatesAvailable, createApplication, createCandidate, fillCandidate, findCandidateByEmail, getApplication,
  getCandidate, linkSession, listApplications, listCandidates, updateApplication, updateCandidate,
} from "@/lib/db/ats";
import { DuplicateEmailError, type Application, type Candidate, type CandidateDetails } from "@/lib/db/ats/types";
import type { InterviewSession, Job } from "@/lib/db/types";
import { candidateDisplayName, type CandidateIdentity } from "@/lib/interview/greeting";

const now = () => new Date().toISOString();

export const candidateLabel = (candidate: CandidateIdentity & { email: string | null }): string =>
  candidateDisplayName(candidate) || candidate.email || "Candidat sans nom";

export const BEING_ERASED = "Ce candidat est en cours de suppression définitive.";

/**
 * The erasure marks the candidate, then deletes what it finds. Whoever adds something checks this after writing, and
 * takes it back when false: whatever the order, nothing is left.
 */
export async function isKept(candidate: Pick<Candidate, "agency_id" | "id">): Promise<boolean> {
  const current = await getCandidate(candidate.agency_id, candidate.id);
  return Boolean(current && !current.erasing_at);
}

/** The candidate with this e-mail, or a new one. Two requests at the same time end with the same record. */
export async function findOrCreateCandidate(
  agencyId: string, details: CandidateDetails,
): Promise<{ candidate: Candidate; created: boolean }> {
  const { email } = details;
  const known = email && (await findCandidateByEmail(agencyId, email));
  if (known) return { candidate: known, created: false };
  const t = now();
  try {
    const candidate = await createCandidate({
      id: randomUUID(), agency_id: agencyId, ...details, created_at: t, last_contact_at: t, archived_at: null,
      erasing_at: null,
    });
    return { candidate, created: true };
  } catch (err) {
    const winner = err instanceof DuplicateEmailError && email ? await findCandidateByEmail(agencyId, email) : null;
    if (!winner) throw err;
    return { candidate: winner, created: false };
  }
}

/** The application of a candidate to a job, or a spontaneous one. It is created when it does not exist. */
export function applyTo(candidate: Candidate, job: Pick<Job, "id" | "title"> | null): Promise<Application> {
  const t = now();
  return createApplication({
    id: randomUUID(), agency_id: candidate.agency_id, candidate_id: candidate.id,
    job_id: job?.id ?? null, job_title: job?.title ?? null, stage: "to_qualify",
    match: null, match_started_at: null, created_at: t, stage_changed_at: t,
  });
}

/** A new contact also brings an archived candidate back. */
export const contacted = () => ({ last_contact_at: now(), archived_at: null });

/** Completes a known candidate. What the record already says always wins. null when the candidate is being erased. */
export async function completeCandidate(
  { agency_id, id }: Candidate, details: Partial<Omit<CandidateDetails, "email">>,
): Promise<Candidate | null> {
  await fillCandidate(agency_id, id, details);
  return updateCandidate(agency_id, id, contacted());
}

/** An empty field of a form does not empty the record. */
const typedOnly = ({ civility, first_name, last_name }: CandidateIdentity): Partial<CandidateIdentity> => ({
  ...(civility && { civility }), ...(first_name && { first_name }), ...(last_name && { last_name }),
});

/** Moves the application forward. A decision taken by a person in the meantime wins. */
async function advance(application: Application, event: "interview_sent" | "interview_done"): Promise<void> {
  const { agency_id, id, stage } = application;
  const next = stageAfter(stage, event);
  if (next !== stage) await updateApplication(agency_id, id, { stage: next, stage_changed_at: now() }, stage);
}

/** Creates an interview link. null when the job is not open, or when the candidate is erased. */
export async function createLink(input: {
  application: Application; candidate: Candidate; job: Job; identity: CandidateIdentity; maxAttempts: number; days?: number;
}): Promise<InterviewSession | null> {
  const { application, candidate, job, identity } = input;
  if (!candidate.email || job.status !== "open") return null;
  const patch = { ...typedOnly(identity), ...contacted() };
  if (!(await updateCandidate(candidate.agency_id, candidate.id, patch))) return null;
  const session = await createSession(candidate.agency_id, {
    jobId: job.id,
    candidateEmail: candidate.email,
    candidateLabel: candidateDisplayName(identity),
    candidate: identity,
    maxAttempts: input.maxAttempts,
    applicationId: application.id,
    expiresAt: expiryIn(input.days),
  }).catch(async (err) => {
    // The application can disappear with the candidate just before.
    if (await isKept(candidate)) throw err;
    return null;
  });
  if (!session) return null;
  if (!(await isKept(candidate))) {
    await deleteSession(candidate.agency_id, session.id);
    return null;
  }
  await advance(application, "interview_sent");
  return session;
}

const identityOf = (session: InterviewSession): CandidateIdentity => {
  const identity = {
    civility: session.candidate_civility,
    first_name: session.candidate_first_name,
    last_name: session.candidate_last_name,
  };
  if (identity.first_name || identity.last_name) return identity;
  const label = session.candidate_label.trim();
  if (!label || label.includes("@") || /^candidat\b/i.test(label)) return identity;
  return { ...identity, last_name: label };
};

const emailOf = (session: InterviewSession) => session.candidate_email?.trim().toLowerCase() || null;

/** Copies onto the record what the interview already knows and the record does not. */
async function remember(candidate: Candidate, session: InterviewSession): Promise<void> {
  if (candidate.erasing_at) return;
  const identity = typedOnly(identityOf(session));
  const email = emailOf(session);
  try {
    await fillCandidate(candidate.agency_id, candidate.id, {
      ...identity,
      ...(!candidate.email && email ? { email } : {}),
    });
  } catch (err) {
    if (!(err instanceof DuplicateEmailError)) throw err;
    await fillCandidate(candidate.agency_id, candidate.id, identity);
  }
}

/**
 * An interview always belongs to a candidate. A link created before the record existed gets one,
 * with the name and e-mail already on the interview.
 */
export async function attachSession(session: InterviewSession): Promise<InterviewSession> {
  if (!candidatesAvailable() || session.is_synthetic) return session;
  const identity = identityOf(session);
  if (session.application_id) {
    const application = await getApplication(session.agency_id, session.application_id);
    const candidate = application && (await getCandidate(session.agency_id, application.candidate_id));
    if (candidate) await remember(candidate, session);
    return session;
  }
  const { candidate } = await findOrCreateCandidate(session.agency_id, { ...identity, email: emailOf(session), phone: null });
  if (candidate.erasing_at) return session;
  await remember(candidate, session);
  const job = await getJob(session.agency_id, session.job_id);
  const application = await applyTo(candidate, job);
  const linked = (await linkSession(session.agency_id, session.id, application.id)) ?? session;
  await advance(application, session.status === "completed" ? "interview_done" : "interview_sent");
  return linked;
}

/** Links every interview of the agency that has no candidate yet. */
export async function attachAgencySessions(agencyId: string): Promise<void> {
  if (!candidatesAvailable()) return;
  const sessions = await listSessions(agencyId);
  for (const session of sessions) {
    try {
      await attachSession(session);
    } catch (err) {
      console.error("[candidates] interview not linked", { session: session.id, err });
    }
  }
}

/** The candidate file behind each interview, for the lists. */
export async function candidatesOfSessions(
  agencyId: string, sessions: Pick<InterviewSession, "id" | "application_id">[],
): Promise<Map<string, { id: string; label: string }>> {
  const found = new Map<string, { id: string; label: string }>();
  if (!candidatesAvailable()) return found;
  const applicationIds = [...new Set(sessions.map((session) => session.application_id).filter((id) => id !== null))];
  if (!applicationIds.length) return found;
  const candidates = new Map((await listCandidates(agencyId)).map((candidate) => [candidate.id, candidate]));
  const applications = await listApplications(agencyId, { candidateIds: [...candidates.keys()] });
  const byApplication = new Map(applications.map((application) => [application.id, application]));
  for (const session of sessions) {
    const application = session.application_id ? byApplication.get(session.application_id) : null;
    const candidate = application && candidates.get(application.candidate_id);
    if (candidate) found.set(session.id, { id: candidate.id, label: candidateLabel(candidate) });
  }
  return found;
}

/** Call it when an interview ends. Never throws: the report of the candidate matters more. */
export async function interviewEnded(session: InterviewSession): Promise<void> {
  try {
    const linked = await attachSession(session);
    if (!linked.application_id) return;
    const application = await getApplication(linked.agency_id, linked.application_id);
    if (!application) return;
    await advance(application, "interview_done");
    await updateCandidate(linked.agency_id, application.candidate_id, { last_contact_at: now() });
  } catch (err) {
    console.error("[candidates] end of the interview not noted", { application: session.application_id, err });
  }
}
