// Single entry point for data: mock (default), private Postgres (DATABASE_URL), or Supabase Cloud.
import "server-only";
import { supabaseConfigured } from "@/lib/db/client";
import { candidatePayloadOf, dashboardOf } from "@/lib/db/helpers";
import * as mock from "@/lib/db/mock";
import { databaseConfigured } from "@/lib/db/pg";
import * as postgres from "@/lib/db/postgres-store";
import * as remote from "@/lib/db/supabase-store";
import type { CandidateSessionPayload, Job } from "@/lib/db/types";
import { env } from "@/lib/env";

export {
  DEMO_ACCOUNT, DEMO_IDS, defaultInterviewer, durationSeconds, jobBrief, type SessionContext,
} from "@/lib/db/helpers";

type StoreApi = Omit<typeof mock, "mockDb" | "saveMockDb">;
const remoteStore: StoreApi = remote;
const postgresStore: StoreApi = postgres;

/** True when data lives in private PostgreSQL (Dokploy Option A). */
export const usingPostgres = () => !env.useMockDb() && databaseConfigured();

/** True when data lives in Supabase Cloud (legacy path during migration). */
export const usingSupabase = () => !env.useMockDb() && !usingPostgres() && supabaseConfigured();

const store = (): StoreApi => {
  if (usingPostgres()) return postgresStore;
  if (usingSupabase()) return remoteStore;
  return mock;
};

// Accounts and agencies
export const authenticate: StoreApi["authenticate"] = (...a) => store().authenticate(...a);
export const demoRecruiter: StoreApi["demoRecruiter"] = (...a) => store().demoRecruiter(...a);
export const getRecruiter: StoreApi["getRecruiter"] = (...a) => store().getRecruiter(...a);
export const getAgency: StoreApi["getAgency"] = (...a) => store().getAgency(...a);
export const createAgencyWithRecruiter: StoreApi["createAgencyWithRecruiter"] = (...a) => store().createAgencyWithRecruiter(...a);
export const listAgencyRecruiters: StoreApi["listAgencyRecruiters"] = (...a) => store().listAgencyRecruiters(...a);
export const listAgencyInvites: StoreApi["listAgencyInvites"] = (...a) => store().listAgencyInvites(...a);
export const getAgencyInviteByToken: StoreApi["getAgencyInviteByToken"] = (...a) => store().getAgencyInviteByToken(...a);
export const createAgencyInvite: StoreApi["createAgencyInvite"] = (...a) => store().createAgencyInvite(...a);
export const acceptAgencyInvite: StoreApi["acceptAgencyInvite"] = (...a) => store().acceptAgencyInvite(...a);
export const revokeAgencyInvite: StoreApi["revokeAgencyInvite"] = (...a) => store().revokeAgencyInvite(...a);
export const createSupportTicket: StoreApi["createSupportTicket"] = (...a) => store().createSupportTicket(...a);
export const listSupportTicketsForRecruiter: StoreApi["listSupportTicketsForRecruiter"] = (...a) =>
  store().listSupportTicketsForRecruiter(...a);
export const listAllSupportTickets: StoreApi["listAllSupportTickets"] = (...a) => store().listAllSupportTickets(...a);
export const closeSupportTicket: StoreApi["closeSupportTicket"] = (...a) => store().closeSupportTicket(...a);
export const listDraftJobsForAdmin: StoreApi["listDraftJobsForAdmin"] = (...a) => store().listDraftJobsForAdmin(...a);
export const updateAgencyRecruiterRole: StoreApi["updateAgencyRecruiterRole"] = (...a) => store().updateAgencyRecruiterRole(...a);
export const updateAgency: StoreApi["updateAgency"] = (...a) => store().updateAgency(...a);
export const updateInterviewer: StoreApi["updateInterviewer"] = (...a) => store().updateInterviewer(...a);
export const updateAgencyBranding: StoreApi["updateAgencyBranding"] = (...a) => store().updateAgencyBranding(...a);
export const ensureStarterJobs: StoreApi["ensureStarterJobs"] = (...a) => store().ensureStarterJobs(...a);

// Jobs
export const listJobs: StoreApi["listJobs"] = (...a) => store().listJobs(...a);
export const getJob: StoreApi["getJob"] = (...a) => store().getJob(...a);

/** The daily job deletes what is left if this fails, so it never blocks the caller. */
async function deleteVideos(run: (l: typeof import("@/lib/recording/lifecycle")) => Promise<unknown>): Promise<void> {
  try {
    await run(await import("@/lib/recording/lifecycle"));
  } catch (err) {
    console.error("[recordings] deletion will be retried", err);
  }
}

async function withoutVideosWhenClosed(job: Job | null): Promise<Job | null> {
  if (job?.status === "closed") await deleteVideos((l) => l.purgeJobRecordings(job.agency_id, job.id));
  return job;
}

/** Closing a job also deletes its videos. */
export const upsertJob: StoreApi["upsertJob"] = async (...a) => withoutVideosWhenClosed(await store().upsertJob(...a));
/** Closing a job also deletes its videos. */
export const setJobStatus: StoreApi["setJobStatus"] = async (...a) =>
  withoutVideosWhenClosed(await store().setJobStatus(...a));
export const publicDemoJob: StoreApi["publicDemoJob"] = (...a) => store().publicDemoJob(...a);

// Interviews, recruiter side
export const createSession: StoreApi["createSession"] = (...a) => store().createSession(...a);
export const createPublicDemoSession: StoreApi["createPublicDemoSession"] = async (...a) => {
  if (!env.publicDemo()) return null;
  return store().createPublicDemoSession(...a);
};
export const listSessions: StoreApi["listSessions"] = (...a) => store().listSessions(...a);
export const getSession: StoreApi["getSession"] = (...a) => store().getSession(...a);
export const updateSessionReview: StoreApi["updateSessionReview"] = (...a) => store().updateSessionReview(...a);
/** Deletes an interview with its transcript, reports and videos. */
export const deleteSession: StoreApi["deleteSession"] = async (agencyId, id) => {
  if (!(await getSession(agencyId, id))) return false;
  await deleteVideos((l) => l.purgeSessionRecordings(id, "session_deleted"));
  return store().deleteSession(agencyId, id);
};
export const getTranscript: StoreApi["getTranscript"] = (...a) => store().getTranscript(...a);
export const getReport: StoreApi["getReport"] = (...a) => store().getReport(...a);
export const listReports: StoreApi["listReports"] = (...a) => store().listReports(...a);

export async function getDashboard(agencyId: string) {
  await ensureStarterJobs(agencyId);
  const [jobs, sessions] = await Promise.all([listJobs(agencyId), listSessions(agencyId)]);
  return dashboardOf(jobs, sessions);
}

// Interviews, candidate side
export const getSessionByToken: StoreApi["getSessionByToken"] = (...a) => store().getSessionByToken(...a);
export const getSessionContext: StoreApi["getSessionContext"] = (...a) => store().getSessionContext(...a);
export const markStarted: StoreApi["markStarted"] = (...a) => store().markStarted(...a);
export const recordFact: StoreApi["recordFact"] = (...a) => store().recordFact(...a);
export const appendTranscript: StoreApi["appendTranscript"] = (...a) => store().appendTranscript(...a);
export const completeSession: StoreApi["completeSession"] = (...a) => store().completeSession(...a);
export const enrichSparseSessionReports: StoreApi["enrichSparseSessionReports"] = (...a) =>
  store().enrichSparseSessionReports(...a);

export async function toCandidatePayload(
  token: string,
  experience: Omit<CandidateSessionPayload["experience"], "persona_name">,
): Promise<CandidateSessionPayload | null> {
  const ctx = await getSessionContext(token);
  return ctx ? candidatePayloadOf(ctx, experience) : null;
}

// Private-auth helpers (no-ops / unavailable on mock & supabase paths except via postgres store)
export const createPasswordResetToken = (...a: Parameters<typeof postgres.createPasswordResetToken>) => {
  if (!usingPostgres()) return Promise.resolve(null);
  return postgres.createPasswordResetToken(...a);
};
export const consumePasswordResetToken = (...a: Parameters<typeof postgres.consumePasswordResetToken>) => {
  if (!usingPostgres()) return Promise.resolve(false);
  return postgres.consumePasswordResetToken(...a);
};
