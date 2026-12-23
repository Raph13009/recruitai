// Durable Postgres store (private Option A). Same surface as mock.ts / supabase-store.ts.
// Auth: scrypt password_hash on recruiters (no Supabase Auth).
import "server-only";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { agencyAdminId, canSetRecruiterRole, withRole } from "@/lib/auth/permissions";
import { defaultBranding } from "@/lib/branding";
import {
  DEMO_ACCOUNT, DEMO_IDS, defaultInterviewer, jobBrief, normalizeAgency, normalizeSession,
  withTiming, type SessionContext,
} from "@/lib/db/helpers";
import { query, withTransaction } from "@/lib/db/pg";
import type {
  Agency, AgencyBranding, AgencyInvite, EndReason, InterviewConfig, InterviewEngineKind, InterviewMode,
  DraftJobAdminRow, InterviewSession, InterviewerSettings, Job, JobStatus, Recruiter, RecruiterRole, Report,
  SupportTicket, SupportTicketAdminRow, SupportTicketCategory, TranscriptRole, TranscriptTurn,
  UpdateRecruiterRoleResult,
} from "@/lib/db/types";
import { env } from "@/lib/env";
import { applyFact, emptyMemory, type CandidateMemory, type FactInput } from "@/lib/interview/memory";
import { AI_DISCLOSURE_TEMPLATE, DEFAULT_PERSONA } from "@/lib/interview/prompt";
import { buildReportWithTranscriptEnrichment } from "@/lib/interview/report-memory";
import { reportDeclaredEmpty } from "@/lib/interview/report";
import { getDemoJobFacts, type JobFacts } from "@/lib/job";
import { syncPromptPackJobs as runPromptPackSync } from "@/lib/db/sync-prompt-pack-jobs";
import {
  isLegacyStarterJob,
  requireScenario,
  scenarioResourceIds,
  scenarioToJobFacts,
} from "@/lib/scenarios";

const now = () => new Date().toISOString();
const newToken = () => randomBytes(18).toString("base64url");
const asAgency = (row: unknown) => normalizeAgency(row as Agency);
const asSession = (row: unknown) => normalizeSession(row as InterviewSession);
const asRecruiter = (row: Recruiter): Recruiter => ({ ...row, role: withRole(row.role) });
const INVITE_TTL_MS = 7 * 24 * 60 * 60_000;
const RESET_TTL_MS = 60 * 60_000;

type DbRecruiter = Recruiter & { password_hash: string | null; must_reset_password: boolean };

function publicRecruiter(row: DbRecruiter): Recruiter {
  return asRecruiter({
    id: row.id,
    agency_id: row.agency_id,
    full_name: row.full_name,
    email: row.email,
    role: row.role,
    created_at: row.created_at,
  });
}

async function recruiterByEmail(email: string): Promise<DbRecruiter | null> {
  const { rows } = await query<DbRecruiter>(
    `select * from recruiters where lower(email) = lower($1) limit 1`,
    [email.trim()],
  );
  return rows[0] ?? null;
}

export async function getRecruiter(id: string): Promise<Recruiter | null> {
  const { rows } = await query<DbRecruiter>(`select * from recruiters where id = $1`, [id]);
  return rows[0] ? publicRecruiter(rows[0]) : null;
}

export async function authenticate(email: string, password: string): Promise<Recruiter | null> {
  const row = await recruiterByEmail(email);
  if (!row?.password_hash) return null;
  if (row.must_reset_password) return null;
  if (!verifyPassword(password, row.password_hash)) return null;
  return publicRecruiter(row);
}

async function ensureDemoAgency(): Promise<void> {
  const { rows } = await query(`select id from agencies where id = $1`, [DEMO_IDS.agency]);
  if (rows[0]) return;
  await query(
    `insert into agencies (id, name, interviewer, branding, created_at)
     values ($1, $2, $3::jsonb, $4::jsonb, $5)`,
    [DEMO_IDS.agency, "Interim Express", JSON.stringify(defaultInterviewer()), JSON.stringify(defaultBranding()), now()],
  );
}

export async function demoRecruiter(): Promise<Recruiter | null> {
  const found = await recruiterByEmail(DEMO_ACCOUNT.email);
  if (found) return publicRecruiter(found);
  await ensureDemoAgency();
  const t = now();
  const { rows } = await query<DbRecruiter>(
    `insert into recruiters (id, agency_id, full_name, email, role, password_hash, must_reset_password, created_at)
     values ($1, $2, $3, $4, 'owner', $5, false, $6)
     on conflict (id) do update set password_hash = excluded.password_hash
     returning *`,
    [DEMO_IDS.recruiter, DEMO_IDS.agency, DEMO_ACCOUNT.name, DEMO_ACCOUNT.email, hashPassword(DEMO_ACCOUNT.password), t],
  );
  await query(`update agencies set created_by = $1 where id = $2 and created_by is null`, [
    DEMO_IDS.recruiter,
    DEMO_IDS.agency,
  ]);
  return rows[0] ? publicRecruiter(rows[0]) : null;
}

export async function getAgency(id: string): Promise<Agency | null> {
  const { rows } = await query(`select * from agencies where id = $1`, [id]);
  return rows[0] ? asAgency(rows[0]) : null;
}

export async function createAgencyWithRecruiter(input: {
  agencyName: string; fullName: string; email: string; password: string;
}): Promise<Recruiter | null> {
  const email = input.email.trim().toLowerCase();
  if (await recruiterByEmail(email)) return null;
  const agencyId = randomUUID();
  const userId = randomUUID();
  const agencyName = input.agencyName.trim();
  const t = now();
  try {
    return await withTransaction(async (client) => {
      await client.query(
        `insert into agencies (id, name, interviewer, branding, created_at)
         values ($1, $2, $3::jsonb, $4::jsonb, $5)`,
        [agencyId, agencyName, JSON.stringify(defaultInterviewer()), JSON.stringify(defaultBranding()), t],
      );
      const { rows } = await client.query<DbRecruiter>(
        `insert into recruiters (id, agency_id, full_name, email, role, password_hash, must_reset_password, created_at)
         values ($1, $2, $3, $4, 'owner', $5, false, $6) returning *`,
        [userId, agencyId, input.fullName.trim(), email, hashPassword(input.password), t],
      );
      await client.query(`update agencies set created_by = $1 where id = $2`, [userId, agencyId]);
      return publicRecruiter(rows[0]);
    }).then(async (recruiter) => {
      await syncPromptPackJobs(agencyId, agencyName);
      return recruiter;
    });
  } catch (err) {
    await query(`delete from agencies where id = $1`, [agencyId]).catch(() => undefined);
    throw err;
  }
}

export async function ensureStarterJobs(agencyId: string): Promise<void> {
  const agency = await getAgency(agencyId);
  if (!agency) return;
  const jobs = await listJobs(agencyId);
  const legacyIds = jobs.filter((j) => isLegacyStarterJob(j)).map((j) => j.id);
  if (legacyIds.length) await deleteJobs(agencyId, legacyIds);
  await syncPromptPackJobs(agency.id, agency.name);
}

async function syncPromptPackJobs(agencyId: string, agencyName: string): Promise<void> {
  await runPromptPackSync(agencyId, agencyName, { listJobs, upsertJob, deleteJobs });
}

async function deleteJobs(agencyId: string, jobIds: string[]): Promise<void> {
  if (!jobIds.length) return;
  // Sessions / configs / reports cascade from jobs.
  await query(`delete from jobs where agency_id = $1 and id = any($2::uuid[])`, [agencyId, jobIds]);
}

export async function listAgencyRecruiters(agencyId: string): Promise<Recruiter[]> {
  const { rows } = await query<DbRecruiter>(
    `select * from recruiters where agency_id = $1 order by full_name`,
    [agencyId],
  );
  return rows.map(publicRecruiter);
}

export async function listAgencyInvites(agencyId: string): Promise<AgencyInvite[]> {
  const { rows } = await query<AgencyInvite>(
    `select * from agency_invites where agency_id = $1 and accepted_at is null order by created_at desc`,
    [agencyId],
  );
  return rows;
}

export async function getAgencyInviteByToken(token: string): Promise<(AgencyInvite & { agency_name: string }) | null> {
  const { rows } = await query<AgencyInvite>(`select * from agency_invites where token = $1`, [token]);
  const invite = rows[0];
  if (!invite || invite.accepted_at) return null;
  if (Date.parse(invite.expires_at) < Date.now()) return null;
  const agency = await getAgency(invite.agency_id);
  if (!agency) return null;
  return { ...invite, agency_name: agency.name };
}

export async function createAgencyInvite(input: {
  agencyId: string; email: string; invitedBy: string;
}): Promise<AgencyInvite | null> {
  const email = input.email.trim().toLowerCase();
  if (await recruiterByEmail(email)) return null;
  const { rows: pendingRows } = await query<AgencyInvite>(
    `select * from agency_invites
     where agency_id = $1 and lower(email) = lower($2) and accepted_at is null`,
    [input.agencyId, email],
  );
  const t = now();
  const expires_at = new Date(Date.now() + INVITE_TTL_MS).toISOString();
  const token = newToken();
  if (pendingRows[0]) {
    const { rows } = await query<AgencyInvite>(
      `update agency_invites set token = $1, invited_by = $2, created_at = $3, expires_at = $4
       where id = $5 returning *`,
      [token, input.invitedBy, t, expires_at, pendingRows[0].id],
    );
    return rows[0] ?? null;
  }
  const { rows } = await query<AgencyInvite>(
    `insert into agency_invites (agency_id, email, role, token, invited_by, created_at, expires_at, accepted_at)
     values ($1, $2, 'member', $3, $4, $5, $6, null) returning *`,
    [input.agencyId, email, token, input.invitedBy, t, expires_at],
  );
  return rows[0] ?? null;
}

export async function acceptAgencyInvite(input: {
  token: string; fullName: string; password: string;
}): Promise<Recruiter | null> {
  const invite = await getAgencyInviteByToken(input.token);
  if (!invite) return null;
  if (await recruiterByEmail(invite.email)) return null;
  const userId = randomUUID();
  const t = now();
  return withTransaction(async (client) => {
    const { rows } = await client.query<DbRecruiter>(
      `insert into recruiters (id, agency_id, full_name, email, role, password_hash, must_reset_password, created_at)
       values ($1, $2, $3, $4, 'member', $5, false, $6) returning *`,
      [userId, invite.agency_id, input.fullName.trim(), invite.email, hashPassword(input.password), t],
    );
    await client.query(
      `update agency_invites set accepted_at = $1 where id = $2 and token = $3`,
      [t, invite.id, input.token],
    );
    return publicRecruiter(rows[0]);
  });
}

export async function revokeAgencyInvite(agencyId: string, inviteId: string): Promise<boolean> {
  const { rowCount } = await query(
    `delete from agency_invites where id = $1 and agency_id = $2 and accepted_at is null`,
    [inviteId, agencyId],
  );
  return (rowCount ?? 0) > 0;
}

export async function createSupportTicket(input: {
  agencyId: string;
  recruiterId: string;
  category: SupportTicketCategory;
  subject: string;
  message: string;
}): Promise<SupportTicket> {
  const { rows } = await query<SupportTicket>(
    `insert into support_tickets
       (agency_id, recruiter_id, category, subject, message, status, created_at, closed_at, closure_message)
     values ($1, $2, $3, $4, $5, 'open', $6, null, null)
     returning *`,
    [input.agencyId, input.recruiterId, input.category, input.subject.trim(), input.message.trim(), now()],
  );
  if (!rows[0]) throw new Error("createSupportTicket: insert returned no row");
  return rows[0];
}

export async function listSupportTicketsForRecruiter(recruiterId: string): Promise<SupportTicket[]> {
  const { rows } = await query<SupportTicket>(
    `select * from support_tickets where recruiter_id = $1 order by created_at desc`,
    [recruiterId],
  );
  return rows;
}

export async function listAllSupportTickets(): Promise<SupportTicketAdminRow[]> {
  const { rows } = await query<SupportTicketAdminRow>(
    `select t.*,
            coalesce(a.name, '—') as agency_name,
            coalesce(r.full_name, '—') as recruiter_name,
            coalesce(r.email, '—') as recruiter_email
     from support_tickets t
     left join agencies a on a.id = t.agency_id
     left join recruiters r on r.id = t.recruiter_id
     order by t.created_at desc`,
  );
  return rows;
}

export async function closeSupportTicket(
  ticketId: string,
  closureMessage: string | null,
): Promise<SupportTicket | null> {
  const { rows } = await query<SupportTicket>(
    `update support_tickets
     set status = 'closed', closed_at = $2, closure_message = $3
     where id = $1 and status = 'open'
     returning *`,
    [ticketId, now(), closureMessage?.trim() || null],
  );
  return rows[0] ?? null;
}

export async function updateAgencyRecruiterRole(input: {
  agencyId: string; actorId: string; targetId: string; role: RecruiterRole;
}): Promise<UpdateRecruiterRoleResult> {
  const agency = await getAgency(input.agencyId);
  if (!agency) return "not_found";
  const members = await listAgencyRecruiters(input.agencyId);
  const actor = members.find((r) => r.id === input.actorId);
  const target = members.find((r) => r.id === input.targetId);
  if (!actor || !target) return "not_found";
  const allowed = canSetRecruiterRole({
    actorId: actor.id, actorRole: actor.role, targetId: target.id, targetRole: target.role,
    newRole: input.role, adminId: agencyAdminId(agency, members),
    ownerCount: members.filter((r) => r.role === "owner").length,
  });
  if (!allowed) return "forbidden";
  await query(`update recruiters set role = $1 where id = $2 and agency_id = $3`, [
    input.role, target.id, input.agencyId,
  ]);
  return "ok";
}

export async function updateAgency(agencyId: string, patch: { name: string }): Promise<Agency | null> {
  const name = patch.name.trim();
  const { rows } = await query(`update agencies set name = $1 where id = $2 returning *`, [name, agencyId]);
  if (!rows[0]) return null;
  for (const job of await listJobs(agencyId)) {
    await query(`update jobs set facts = $1::jsonb where id = $2 and agency_id = $3`, [
      JSON.stringify({ ...job.facts, agency: name }), job.id, agencyId,
    ]);
  }
  return asAgency(rows[0]);
}

export async function updateInterviewer(agencyId: string, settings: InterviewerSettings): Promise<Agency | null> {
  const interviewer = { ...settings, persona_name: settings.persona_name.trim() || DEFAULT_PERSONA };
  const { rows } = await query(
    `update agencies set interviewer = $1::jsonb where id = $2 returning *`,
    [JSON.stringify(interviewer), agencyId],
  );
  return rows[0] ? asAgency(rows[0]) : null;
}

export async function updateAgencyBranding(agencyId: string, branding: AgencyBranding): Promise<Agency | null> {
  const merged = { ...defaultBranding(), ...branding };
  const { rows } = await query(
    `update agencies set branding = $1::jsonb where id = $2 returning *`,
    [JSON.stringify(merged), agencyId],
  );
  return rows[0] ? asAgency(rows[0]) : null;
}

export async function listJobs(agencyId: string): Promise<Job[]> {
  const { rows } = await query<Job>(
    `select * from jobs where agency_id = $1 order by created_at desc`,
    [agencyId],
  );
  return rows;
}

export async function getJob(agencyId: string, id: string): Promise<Job | null> {
  const { rows } = await query<Job>(`select * from jobs where id = $1 and agency_id = $2`, [id, agencyId]);
  return rows[0] ?? null;
}

export async function upsertJob(
  agencyId: string,
  input: { id?: string; facts: JobFacts; status?: JobStatus; create?: boolean },
): Promise<Job | null> {
  const t = now();
  if (input.id) {
    const existing = await getJob(agencyId, input.id);
    if (existing) {
      const { rows } = await query<Job>(
        `update jobs set facts = $1::jsonb, title = $2, location = $3, status = $4, updated_at = $5
         where id = $6 and agency_id = $7 returning *`,
        [
          JSON.stringify(input.facts), input.facts.job_title, input.facts.location,
          input.status ?? existing.status, t, existing.id, agencyId,
        ],
      );
      return rows[0] ?? null;
    }
    if (!input.create) return null;
  }
  const jobId = input.id ?? randomUUID();
  const { rows } = await query<Job>(
    `insert into jobs (id, agency_id, title, location, status, facts, created_at, updated_at)
     values ($1, $2, $3, $4, $5, $6::jsonb, $7, $7) returning *`,
    [jobId, agencyId, input.facts.job_title, input.facts.location, input.status ?? "open", JSON.stringify(input.facts), t],
  );
  await query(
    `insert into interview_configs (id, agency_id, job_id, language, voice, ai_disclosure, created_at)
     values ($1, $2, $3, 'fr', $4, $5, $6)`,
    [randomUUID(), agencyId, jobId, env.geminiVoice(), AI_DISCLOSURE_TEMPLATE, t],
  );
  return rows[0] ?? null;
}

export async function setJobStatus(agencyId: string, id: string, status: JobStatus): Promise<Job | null> {
  const { rows } = await query<Job>(
    `update jobs set status = $1, updated_at = $2 where id = $3 and agency_id = $4 returning *`,
    [status, now(), id, agencyId],
  );
  return rows[0] ?? null;
}

/** Beta draft jobs awaiting platform-admin approval (all agencies). */
export async function listDraftJobsForAdmin(): Promise<DraftJobAdminRow[]> {
  const { rows } = await query<DraftJobAdminRow>(
    `select j.*, coalesce(a.name, '—') as agency_name
     from jobs j
     left join agencies a on a.id = j.agency_id
     where j.status = 'draft'
     order by j.created_at desc`,
  );
  return rows;
}

export async function ensureDemoScenarioJob(scenarioId?: string | null): Promise<Job | null> {
  await ensureDemoAgency();
  const scenario = scenarioId ? requireScenario(scenarioId) : null;
  const ids = scenario ? scenarioResourceIds(scenario.id) : { job: DEMO_IDS.job, config: DEMO_IDS.config };
  const facts: JobFacts = scenario ? scenarioToJobFacts(scenario) : getDemoJobFacts();
  const t = now();
  await query(
    `insert into jobs (id, agency_id, title, location, status, facts, created_at, updated_at)
     values ($1, $2, $3, $4, 'open', $5::jsonb, $6, $6)
     on conflict (id) do update set title = excluded.title, location = excluded.location,
       facts = excluded.facts, status = 'open', updated_at = excluded.updated_at`,
    [ids.job, DEMO_IDS.agency, facts.job_title, facts.location, JSON.stringify(facts), t],
  );
  await query(
    `insert into interview_configs (id, agency_id, job_id, language, voice, ai_disclosure, created_at)
     values ($1, $2, $3, 'fr', $4, $5, $6)
     on conflict (id) do update set voice = excluded.voice, ai_disclosure = excluded.ai_disclosure`,
    [ids.config, DEMO_IDS.agency, ids.job, env.geminiVoice(), AI_DISCLOSURE_TEMPLATE, t],
  );
  return getJob(DEMO_IDS.agency, ids.job);
}

export async function publicDemoJob(): Promise<Job | null> {
  return ensureDemoScenarioJob(null);
}

async function insertSession(
  job: Job,
  input: { label?: string; email?: string | null; invited?: boolean; maxAttempts?: number } = {},
): Promise<InterviewSession | null> {
  const { rows: configs } = await query<{ id: string }>(
    `select id from interview_configs where job_id = $1 limit 1`,
    [job.id],
  );
  if (!configs[0]) return null;
  const email = input.email?.trim().toLowerCase() || null;
  const label = input.label?.trim() || email || "Candidat anonyme";
  const maxAttempts = Math.min(5, Math.max(1, input.maxAttempts ?? 1));
  const t = now();
  const session: InterviewSession = {
    id: randomUUID(), agency_id: job.agency_id, job_id: job.id, interview_config_id: configs[0].id,
    token: newToken(), candidate_label: label, candidate_email: email,
    invited_at: input.invited ? t : null, is_synthetic: false,
    status: "created", mode: null, engine: null, end_reason: null, live_starts: 0,
    max_attempts: maxAttempts, attempts_used: 0, memory: emptyMemory(),
    recruiter_status: "to_review", recruiter_rating: null, is_favorite: false, next_action: null,
    created_at: t, started_at: null, completed_at: null,
  };
  const { rows } = await query(
    `insert into sessions (
      id, agency_id, job_id, interview_config_id, token, candidate_label, candidate_email, invited_at,
      is_synthetic, status, mode, engine, end_reason, live_starts, max_attempts, attempts_used, memory,
      recruiter_status, recruiter_rating, is_favorite, next_action, created_at, started_at, completed_at
    ) values (
      $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17::jsonb,$18,$19,$20,$21,$22,$23,$24
    ) returning *`,
    [
      session.id, session.agency_id, session.job_id, session.interview_config_id, session.token,
      session.candidate_label, session.candidate_email, session.invited_at, session.is_synthetic,
      session.status, session.mode, session.engine, session.end_reason, session.live_starts,
      session.max_attempts, session.attempts_used,
      JSON.stringify(session.memory), session.recruiter_status, session.recruiter_rating,
      session.is_favorite, session.next_action, session.created_at, session.started_at, session.completed_at,
    ],
  );
  return rows[0] ? asSession(rows[0]) : null;
}

export async function createSession(
  agencyId: string,
  input: { jobId: string; candidateEmail?: string; candidateLabel?: string; maxAttempts?: number },
): Promise<InterviewSession | null> {
  const job = await getJob(agencyId, input.jobId);
  if (!job || job.status !== "open") return null;
  return insertSession(job, {
    label: input.candidateLabel,
    email: input.candidateEmail,
    invited: Boolean(input.candidateEmail),
    maxAttempts: input.maxAttempts,
  });
}

export async function createPublicDemoSession(scenarioId?: string | null): Promise<InterviewSession | null> {
  const job = await ensureDemoScenarioJob(scenarioId);
  return job
    ? insertSession(job, { label: scenarioId ? `Essai · ${requireScenario(scenarioId).name}` : "Essai public" })
    : null;
}

export async function listSessions(agencyId: string, filter: { jobId?: string } = {}): Promise<InterviewSession[]> {
  const params: unknown[] = [agencyId];
  let sql = `select * from sessions where agency_id = $1`;
  if (filter.jobId) {
    params.push(filter.jobId);
    sql += ` and job_id = $2`;
  }
  sql += ` order by created_at desc`;
  const { rows } = await query(sql, params);
  return rows.map(asSession);
}

export async function getSession(agencyId: string, id: string): Promise<InterviewSession | null> {
  const { rows } = await query(`select * from sessions where id = $1 and agency_id = $2`, [id, agencyId]);
  return rows[0] ? asSession(rows[0]) : null;
}

export type SessionReviewPatch = {
  recruiter_status?: InterviewSession["recruiter_status"];
  recruiter_rating?: number | null;
  is_favorite?: boolean;
  next_action?: InterviewSession["next_action"];
};

export async function updateSessionReview(
  agencyId: string,
  id: string,
  patch: SessionReviewPatch,
): Promise<InterviewSession | null> {
  const existing = await getSession(agencyId, id);
  if (!existing) return null;
  const next = {
    recruiter_status: patch.recruiter_status ?? existing.recruiter_status,
    recruiter_rating: patch.recruiter_rating !== undefined ? patch.recruiter_rating : existing.recruiter_rating,
    is_favorite: patch.is_favorite ?? existing.is_favorite,
    next_action: patch.next_action !== undefined ? patch.next_action : existing.next_action,
  };
  const { rows } = await query(
    `update sessions set recruiter_status = $1, recruiter_rating = $2, is_favorite = $3, next_action = $4
     where id = $5 and agency_id = $6 returning *`,
    [next.recruiter_status, next.recruiter_rating, next.is_favorite, next.next_action, id, agencyId],
  );
  return rows[0] ? asSession(rows[0]) : null;
}

export async function deleteSession(agencyId: string, id: string): Promise<boolean> {
  const { rowCount } = await query(`delete from sessions where id = $1 and agency_id = $2`, [id, agencyId]);
  return (rowCount ?? 0) > 0;
}

export async function getTranscript(sessionId: string, attemptNumber?: number): Promise<TranscriptTurn[]> {
  if (attemptNumber != null) {
    const { rows } = await query<TranscriptTurn>(
      `select * from transcripts where session_id = $1 and attempt_number = $2 order by seq asc`,
      [sessionId, attemptNumber],
    );
    return rows.map(withTiming);
  }
  const { rows } = await query<TranscriptTurn>(
    `select * from transcripts where session_id = $1 order by attempt_number asc, seq asc`,
    [sessionId],
  );
  return rows.map(withTiming);
}

export async function listReports(sessionId: string): Promise<Report[]> {
  const { rows } = await query<Report>(
    `select * from reports where session_id = $1 order by attempt_number asc`,
    [sessionId],
  );
  return rows.map((r) => ({ ...r, attempt_number: r.attempt_number ?? 1, analysis: r.analysis ?? null }));
}

export async function getReport(sessionId: string, attemptNumber?: number): Promise<Report | null> {
  if (attemptNumber != null) {
    const { rows } = await query<Report>(
      `select * from reports where session_id = $1 and attempt_number = $2`,
      [sessionId, attemptNumber],
    );
    const row = rows[0];
    return row ? { ...row, attempt_number: row.attempt_number ?? attemptNumber, analysis: row.analysis ?? null } : null;
  }
  const rows = await listReports(sessionId);
  return rows.at(-1) ?? null;
}

export async function getSessionByToken(token: string): Promise<InterviewSession | null> {
  const { rows } = await query(`select * from sessions where token = $1`, [token]);
  return rows[0] ? asSession(rows[0]) : null;
}

export async function getSessionContext(token: string): Promise<SessionContext | null> {
  const session = await getSessionByToken(token);
  if (!session) return null;
  const [job, agency, configRes] = await Promise.all([
    getJob(session.agency_id, session.job_id),
    getAgency(session.agency_id),
    query(`select * from interview_configs where id = $1`, [session.interview_config_id]),
  ]);
  const config = configRes.rows[0] as InterviewConfig | undefined;
  if (!job || !agency || !config) return null;
  return { session, job, brief: jobBrief(job), agency, config };
}

async function patchSession(id: string, patch: Partial<InterviewSession>): Promise<InterviewSession> {
  const keys = Object.keys(patch) as (keyof InterviewSession)[];
  if (!keys.length) {
    const { rows } = await query(`select * from sessions where id = $1`, [id]);
    return asSession(rows[0]);
  }
  const sets: string[] = [];
  const params: unknown[] = [];
  let i = 1;
  for (const key of keys) {
    sets.push(`${key} = $${i++}${key === "memory" ? "::jsonb" : ""}`);
    const value = patch[key];
    params.push(key === "memory" ? JSON.stringify(value) : value);
  }
  params.push(id);
  const { rows } = await query(
    `update sessions set ${sets.join(", ")} where id = $${i} returning *`,
    params,
  );
  return asSession(rows[0]);
}

export async function markStarted(token: string, mode: InterviewMode, engine: InterviewEngineKind): Promise<number> {
  const session = await getSessionByToken(token);
  if (!session) return 0;
  if (session.status === "completed") {
    if (session.attempts_used >= session.max_attempts) return session.live_starts;
  }
  const freshAttempt = session.status === "completed";
  const updated = await patchSession(session.id, {
    status: "in_progress",
    mode,
    engine,
    started_at: freshAttempt ? now() : (session.started_at ?? now()),
    live_starts: freshAttempt ? 1 : session.live_starts + 1,
    ...(freshAttempt ? { end_reason: null, completed_at: null, memory: emptyMemory() } : {}),
  });
  return updated.live_starts;
}

export async function recordFact(token: string, input: FactInput): Promise<CandidateMemory | null> {
  const session = await getSessionByToken(token);
  if (!session) return null;
  const job = await getJob(session.agency_id, session.job_id);
  const memory = applyFact(session.memory, input, job?.facts.working_hours ?? []);
  await patchSession(session.id, { memory });
  return memory;
}

export async function appendTranscript(
  token: string,
  turns: { role: TranscriptRole; text: string }[],
  conversationId?: string,
): Promise<number> {
  const session = await getSessionByToken(token);
  if (!session) return 0;
  const attemptNumber = Math.min(session.max_attempts, Math.max(1, session.attempts_used + 1));
  for (let attempt = 0; ; attempt++) {
    const { rows: countRows } = await query<{ n: string }>(
      `select count(*)::text as n from transcripts where session_id = $1 and attempt_number = $2`,
      [session.id, attemptNumber],
    );
    let seq = Number(countRows[0]?.n ?? 0);
    const rows = turns.map((turn) => ({
      id: randomUUID(),
      session_id: session.id,
      agency_id: session.agency_id,
      attempt_number: attemptNumber,
      seq: ++seq,
      role: turn.role,
      text: turn.text,
      created_at: now(),
    }));
    if (!rows.length) return seq;
    try {
      for (const row of rows) {
        await query(
          `insert into transcripts (id, session_id, agency_id, attempt_number, seq, role, text, created_at, conversation_id)
           values ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
          [row.id, row.session_id, row.agency_id, row.attempt_number, row.seq, row.role, row.text, row.created_at, conversationId ?? null],
        );
      }
      return seq;
    } catch (err) {
      const code = (err as { code?: string }).code;
      if (code !== "23505" || attempt >= 2) throw err;
    }
  }
}

export async function completeSession(token: string, reason: EndReason, usedMode?: InterviewMode): Promise<Report | null> {
  const session = await getSessionByToken(token);
  if (!session) return null;
  const attemptNumber = Math.min(session.max_attempts, Math.max(1, session.attempts_used + 1));
  const existing = await getReport(session.id, attemptNumber);
  if (existing) {
    if (session.attempts_used < attemptNumber) {
      await patchSession(session.id, {
        status: "completed",
        completed_at: session.completed_at ?? now(),
        end_reason: session.end_reason ?? reason,
        attempts_used: attemptNumber,
      });
    }
    return existing;
  }
  const job = await getJob(session.agency_id, session.job_id);
  if (!job) return null;
  const closed = await patchSession(session.id, {
    status: "completed",
    completed_at: now(),
    end_reason: reason,
    attempts_used: attemptNumber,
    ...(usedMode && session.mode ? { mode: usedMode } : {}),
  });
  const turns = await getTranscript(session.id, attemptNumber);
  const { content, memory, fromTranscript } = await buildReportWithTranscriptEnrichment({
    session: closed,
    job: jobBrief(job),
    turns,
    endReason: reason,
    transcriptTurns: turns.length,
  });
  if (fromTranscript) {
    await patchSession(session.id, { memory });
  }
  const report: Omit<Report, "analysis"> = {
    id: randomUUID(),
    session_id: closed.id,
    agency_id: closed.agency_id,
    attempt_number: attemptNumber,
    created_at: now(),
    content,
  };
  try {
    const { rows } = await query(
      `insert into reports (id, session_id, agency_id, attempt_number, content, created_at)
       values ($1,$2,$3,$4,$5::jsonb,$6) returning *`,
      [report.id, report.session_id, report.agency_id, report.attempt_number, JSON.stringify(report.content), report.created_at],
    );
    return rows[0] ? { ...(rows[0] as Report), attempt_number: (rows[0] as Report).attempt_number ?? attemptNumber } : null;
  } catch (err) {
    const again = await getReport(session.id, attemptNumber);
    if (again) return again;
    throw err;
  }
}

/** Backfill empty factual reports from transcript (Gemini). */
export async function enrichSparseSessionReports(agencyId: string, sessionId: string): Promise<number> {
  const session = await getSession(agencyId, sessionId);
  if (!session) return 0;
  const job = await getJob(agencyId, session.job_id);
  if (!job) return 0;
  const brief = jobBrief(job);
  const reports = await listReports(sessionId);
  let updated = 0;
  let latestMemory = session.memory;

  for (const report of reports) {
    if (!reportDeclaredEmpty(report.content)) continue;
    const attempt = report.attempt_number ?? 1;
    const turns = await getTranscript(sessionId, attempt);
    if (!turns.some((t) => t.role === "candidate" && t.text.trim())) continue;

    const { content, memory, fromTranscript } = await buildReportWithTranscriptEnrichment({
      session: { ...session, memory: latestMemory, end_reason: session.end_reason ?? report.content.end_reason },
      job: brief,
      turns,
      endReason: (session.end_reason ?? report.content.end_reason ?? "completed") as EndReason,
      transcriptTurns: turns.length,
    });
    if (!fromTranscript || reportDeclaredEmpty(content)) continue;

    await query(`update reports set content = $1::jsonb where id = $2 and agency_id = $3`, [
      JSON.stringify(content),
      report.id,
      agencyId,
    ]);
    latestMemory = memory;
    updated += 1;
  }

  if (updated > 0) {
    await patchSession(sessionId, { memory: latestMemory });
  }
  return updated;
}

// ---------------------------------------------------------------------------
// Password reset (private auth)
// ---------------------------------------------------------------------------

function hashResetToken(raw: string): string {
  return createHash("sha256").update(raw).digest("hex");
}

/** Creates a one-time reset token. Returns the raw token to email (never store raw). */
export async function createPasswordResetToken(email: string): Promise<string | null> {
  const recruiter = await recruiterByEmail(email);
  if (!recruiter) return null;
  const raw = randomBytes(32).toString("base64url");
  const expires = new Date(Date.now() + RESET_TTL_MS).toISOString();
  await query(
    `insert into password_reset_tokens (recruiter_id, token_hash, expires_at) values ($1, $2, $3)`,
    [recruiter.id, hashResetToken(raw), expires],
  );
  return raw;
}

export async function consumePasswordResetToken(rawToken: string, newPassword: string): Promise<boolean> {
  const tokenHash = hashResetToken(rawToken);
  const { rows } = await query<{ id: string; recruiter_id: string }>(
    `select id, recruiter_id from password_reset_tokens
     where token_hash = $1 and used_at is null and expires_at > now()`,
    [tokenHash],
  );
  const row = rows[0];
  if (!row) return false;
  await withTransaction(async (client) => {
    await client.query(
      `update recruiters set password_hash = $1, must_reset_password = false where id = $2`,
      [hashPassword(newPassword), row.recruiter_id],
    );
    await client.query(`update password_reset_tokens set used_at = now() where id = $1`, [row.id]);
  });
  return true;
}

/** Mark migrated Auth users that have no local hash yet. */
export async function markMustResetPassword(recruiterId: string): Promise<void> {
  await query(`update recruiters set must_reset_password = true, password_hash = null where id = $1`, [recruiterId]);
}
