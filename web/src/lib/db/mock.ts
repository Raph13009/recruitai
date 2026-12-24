// Local demo store, with the shape of supabase/migrations/*.sql. Used when USE_MOCK_DB is not "false".
// - Lives in the server process; in local development it is also saved to web/.data/store.json so
//   accounts, jobs and interviews survive a restart.
// - On serverless hosts (no writable disk) each instance has its own memory. Candidate interviews then
//   follow the candidate in a signed cookie (Raphaël's fix, lib/db/persist.ts) so the demo works
//   across instances; recruiter data does not. Use Supabase (USE_MOCK_DB=false) for real hosting.
import "server-only";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { dataFile } from "@/lib/data-dir";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { defaultBranding } from "@/lib/branding";
import {
  DEMO_ACCOUNT, DEMO_IDS, UNTIMED, defaultInterviewer, durationSeconds, jobBrief, normalizeAgency, normalizeSession,
  withTiming, type SessionContext, identityColumns, linkColumns,
} from "@/lib/db/helpers";
import { seedAts } from "@/lib/db/ats/seed";
import type { Application, Candidate, CandidateCv } from "@/lib/db/ats/types";
import { readDurableBag, writeDurableBag } from "@/lib/db/persist";
import { agencyAdminId, canSetRecruiterRole, withRole } from "@/lib/auth/permissions";
import type {
  Agency, AgencyBranding, AgencyInvite, EndReason, InterviewConfig, InterviewEngineKind,
  InterviewMode, InterviewRecording, InterviewReview, InterviewSession, InterviewerSettings, Job, JobStatus, Recruiter,
  RecruiterRole, RecordingConsent, Report, SupportTicket, SupportTicketAdminRow, SupportTicketCategory,
  TavusConversationLink, TranscriptRole, TranscriptTurn,
  UpdateRecruiterRoleResult,
} from "@/lib/db/types";
import { env } from "@/lib/env";
import type { CandidateIdentity } from "@/lib/interview/greeting";
import { applyFact, emptyMemory, type CandidateMemory, type FactInput } from "@/lib/interview/memory";
import { AI_DISCLOSURE_TEMPLATE, DEFAULT_PERSONA } from "@/lib/interview/prompt";
import { buildReport } from "@/lib/interview/report";
import { buildReportWithTranscriptEnrichment, fillEmptyReport } from "@/lib/interview/report-memory";
import { formatFrDate, getDemoJobFacts, nextMonday, toJobBrief, type JobFacts } from "@/lib/job";
import { syncPromptPackJobs as runPromptPackSync } from "@/lib/db/sync-prompt-pack-jobs";
import {
  isLegacyStarterJob,
  requireScenario,
  scenarioResourceIds,
  scenarioToJobFacts,
} from "@/lib/scenarios";

/** Credentials stay in this store; the rest of the app only ever sees `Recruiter`. */
type StoredRecruiter = Recruiter & { password_hash: string };

interface Store {
  agencies: Agency[];
  recruiters: StoredRecruiter[];
  agency_invites: AgencyInvite[];
  support_tickets: SupportTicket[];
  jobs: Job[];
  interview_configs: InterviewConfig[];
  sessions: InterviewSession[];
  transcripts: TranscriptTurn[];
  reports: Report[];
  recordings: InterviewRecording[];
  recording_consents: RecordingConsent[];
  tavus_conversations: TavusConversationLink[];
  interview_reviews: InterviewReview[];
  candidates: Candidate[];
  candidate_cvs: CandidateCv[];
  applications: Application[];
}

const storeFile = () => dataFile("store.json");
/** `memoryOnly` is set when the disk cannot be written: the store then lives in memory only. */
const g = globalThis as unknown as { __recruitaiDb?: { store: Store; mtimeMs: number; memoryOnly: boolean } };

const now = () => new Date().toISOString();
const newToken = () => randomBytes(18).toString("base64url");
const clone = <T>(value: T): T => structuredClone(value);
const publicRecruiter = (r: StoredRecruiter): Recruiter => ({
  id: r.id,
  agency_id: r.agency_id,
  full_name: r.full_name,
  email: r.email,
  role: withRole(r.role),
  created_at: r.created_at,
});
const sameEmail = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

// ---------------------------------------------------------------------------
// Persistence
// ---------------------------------------------------------------------------

function fileMtime(): number {
  try {
    return statSync(storeFile()).mtimeMs;
  } catch {
    return 0;
  }
}

function load(): Store | null {
  try {
    const parsed = JSON.parse(readFileSync(storeFile(), "utf8")) as Partial<Store>;
    const tables: (keyof Store)[] = [
    "agencies", "recruiters", "jobs", "interview_configs", "sessions", "transcripts", "reports",
  ];
  if (!tables.every((t) => Array.isArray(parsed[t]))) return null;
  const store = parsed as Store;
  // Older persisted files predate team invites / support tickets.
  if (!Array.isArray(store.agency_invites)) store.agency_invites = [];
  if (!Array.isArray(store.support_tickets)) store.support_tickets = [];
  // Older persisted files predate the interview replay.
  store.recordings ??= [];
  store.recording_consents ??= [];
  store.tavus_conversations ??= [];
  store.interview_reviews ??= [];
  // Older persisted files predate the candidates.
  store.candidates ??= [];
  store.candidate_cvs ??= [];
  store.applications ??= [];
  return store;
  } catch {
    return null;
  }
}

function save() {
  const state = g.__recruitaiDb;
  if (!state || state.memoryOnly) return;
  try {
    const file = storeFile();
    mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.tmp`;
    writeFileSync(tmp, JSON.stringify(state.store));
    renameSync(tmp, file);
    state.mtimeMs = fileMtime();
  } catch {
    // Read-only disk: keep working in memory.
    state.memoryOnly = true;
  }
}

export { db as mockDb, save as saveMockDb };

/** The live store. Reloads when the file changed underneath (another dev process) or was deleted (reset). */
function db(): Store {
  const state = g.__recruitaiDb;
  if (state?.memoryOnly) return state.store;
  if (!env.persistMockDb()) return (g.__recruitaiDb = { store: seed(), mtimeMs: 0, memoryOnly: true }).store;

  const mtimeMs = fileMtime();
  if (state && mtimeMs !== 0 && state.mtimeMs === mtimeMs) return state.store;
  if (mtimeMs !== 0) {
    const loaded = load();
    if (loaded) {
      g.__recruitaiDb = { store: loaded, mtimeMs, memoryOnly: false };
      return loaded;
    }
  }
  // First run, deleted file (reset) or unreadable file: start again from the seed.
  g.__recruitaiDb = { store: seed(), mtimeMs: 0, memoryOnly: false };
  save();
  return g.__recruitaiDb.store;
}

// ---------------------------------------------------------------------------
// Seed: one demo agency, one open job, three synthetic interviews.
// ---------------------------------------------------------------------------

/** Stable ids (same as the Supabase seed) so a demo interview resolves on every server instance. */
function seed(): Store {
  const t = now();
  const agency: Agency = { id: DEMO_IDS.agency, name: "Interim Express", interviewer: defaultInterviewer(), branding: defaultBranding(), created_by: DEMO_IDS.recruiter, created_at: t };
  const recruiter: StoredRecruiter = {
    id: DEMO_IDS.recruiter,
    agency_id: agency.id,
    full_name: DEMO_ACCOUNT.name,
    email: DEMO_ACCOUNT.email,
    role: "owner",
    password_hash: hashPassword(DEMO_ACCOUNT.password),
    created_at: t,
  };
  const facts = { ...getDemoJobFacts(), agency: agency.name };
  const job: Job = {
    id: DEMO_IDS.job, agency_id: agency.id, title: facts.job_title, location: facts.location ?? "",
    status: "open", facts, created_at: t, updated_at: t,
  };
  const config: InterviewConfig = { ...newConfig(job), id: DEMO_IDS.config };
  const store: Store = {
    agency_invites: [],
    support_tickets: [],
    agencies: [agency], recruiters: [recruiter], jobs: [job], interview_configs: [config],
    sessions: [], transcripts: [], reports: [],
    recordings: [], recording_consents: [], tavus_conversations: [], interview_reviews: [],
    candidates: [], candidate_cvs: [], applications: [],
  };
  seedSyntheticCandidates(store, job, config);
  seedAts(store, job);
  return store;
}

function newConfig(job: Job): InterviewConfig {
  return {
    id: randomUUID(), agency_id: job.agency_id, job_id: job.id, language: "fr",
    voice: env.geminiVoice(), ai_disclosure: AI_DISCLOSURE_TEMPLATE, created_at: now(),
  };
}

/** Fictional candidates, so the recruiter space has reports to open. Always flagged as synthetic. */
function seedSyntheticCandidates(store: Store, job: Job, config: InterviewConfig) {
  const hours = job.facts.working_hours;
  const shift: FactInput[] = hours[0] ? [{ field: "shift_preference", raw: hours[0], normalized: hours[0] }] : [];
  const brief = toJobBrief(job.facts);
  const nextMonth = addDaysIso(brief.start_date ?? nextMonday(), 21);
  const minutesAgo = (m: number) => new Date(Date.now() - m * 60_000).toISOString();

  const people: {
    token: string; label: string; startedAgo: number; minutes: number;
    facts: FactInput[]; lines: [TranscriptRole, string][];
  }[] = [
    {
      token: "demo-lea-martin", label: "Léa Martin (synthétique)", startedAgo: 190, minutes: 8,
      facts: [
        { field: "name", raw: "Je m'appelle Léa Martin", normalized: "Léa" },
        { field: "experience_sector", raw: "Deux ans en cabinet, révision et déclarations", normalized: "expertise comptable" },
        { field: "experience_tasks", raw: "Révision, déclarations fiscales, relation clients TPE" },
        { field: "availability", raw: "Je suis disponible immédiatement", normalized: "immediate" },
        ...shift,
      ],
      lines: [
        ["agent", `Bonjour, je suis Camille, une IA. Je mène ce premier entretien pour ${job.facts.agency}, poste ${job.facts.job_title}. Si c'est bon pour vous, on commence ?`],
        ["candidate", "Oui, c'est bon. Je m'appelle Léa Martin."],
        ["agent", "Merci Léa. Qu’est-ce qui vous a intéressé dans ce poste ?"],
        ["candidate", "La relation client et la révision en cabinet, c’est ce que je fais déjà."],
        ["agent", "Quelle expérience avez-vous déjà ?"],
        ["candidate", "Deux ans en cabinet : révision, déclarations fiscales, clients TPE."],
        ["agent", "D'accord. À partir de quand êtes-vous disponible ?"],
        ["candidate", "Je suis disponible immédiatement."],
        ["agent", "Merci Léa. Une personne de l'agence lira le compte rendu. Au revoir."],
      ],
    },
    {
      token: "demo-karim-benali", label: "Karim B. (synthétique)", startedAgo: 75, minutes: 9,
      facts: [
        { field: "name", raw: "Moi c'est Karim", normalized: "Karim" },
        { field: "experience_sector", raw: "Alternance comptabilité puis un an en ESN finance", normalized: "comptabilité" },
        { field: "experience_tasks", raw: "Saisie, lettrage, préparation de bilans avec un collaborateur senior" },
        { field: "availability", raw: "Pas avant le mois prochain", normalized: nextMonth },
        ...shift,
        { field: "candidate_question", raw: "Le télétravail est-il possible ?" },
      ],
      lines: [
        ["agent", `Bonjour, je suis Camille, une IA. Entretien pour ${job.facts.job_title}. Si c'est bon pour vous, on commence ?`],
        ["candidate", "Oui. Moi c'est Karim."],
        ["agent", "Merci Karim. Quelle expérience avez-vous déjà ?"],
        ["candidate", "Alternance compta puis un an en ESN finance : saisie, lettrage, bilans avec un senior."],
        ["agent", "D'accord. À partir de quand êtes-vous disponible ?"],
        ["candidate", "Pas avant le mois prochain. Le télétravail est-il possible ?"],
        ["agent", `C'est noté, à partir du ${formatFrDate(nextMonth)}. Sur le télétravail : jusqu’à 2 jours par semaine hors stage et alternance, selon la fiche. Merci Karim, une personne de l'agence lira le compte rendu. Au revoir.`],
      ],
    },
  ];

  for (const person of people) {
    let memory = emptyMemory();
    for (const fact of person.facts) memory = applyFact(memory, fact, hours);
    const started = minutesAgo(person.startedAgo);
    const completed = minutesAgo(person.startedAgo - person.minutes);
    const session: InterviewSession = {
      id: randomUUID(), agency_id: job.agency_id, job_id: job.id, interview_config_id: config.id,
      token: person.token, candidate_label: person.label, candidate_email: null, ...identityColumns(), ...linkColumns(), invited_at: null, is_synthetic: true,
      status: "completed", mode: "avatar", engine: "gemini", end_reason: "completed", live_starts: 1,
      max_attempts: 1, attempts_used: 1, memory,
      recruiter_status: "to_review", recruiter_rating: null, is_favorite: false, next_action: null,
      created_at: minutesAgo(person.startedAgo + 30), started_at: started, completed_at: completed,
    };
    store.sessions.push(session);
    person.lines.forEach(([role, text], i) =>
      store.transcripts.push({
        id: randomUUID(),
        session_id: session.id,
        agency_id: session.agency_id,
        attempt_number: 1,
        seq: i + 1,
        role,
        text,
        created_at: started,
        ...UNTIMED,
      }),
    );
    store.reports.push({
      id: randomUUID(),
      session_id: session.id,
      agency_id: session.agency_id,
      attempt_number: 1,
      created_at: completed,
      analysis: null,
      content: buildReport({
        sessionId: session.id, candidateLabel: session.candidate_label, isSynthetic: true, mode: session.mode,
        engine: session.engine, endReason: session.end_reason, durationSeconds: person.minutes * 60,
        job: brief, memory, transcriptTurns: person.lines.length, now: new Date(completed),
      }),
    });
  }

  // One invitation that has not been used yet.
  store.sessions.push({
    id: randomUUID(), agency_id: job.agency_id, job_id: job.id, interview_config_id: config.id,
    token: newToken(), candidate_label: "Candidat C-104 (synthétique)", candidate_email: null, ...identityColumns(), ...linkColumns(), invited_at: null,
    is_synthetic: true, status: "created", mode: null, engine: null, end_reason: null, live_starts: 0,
    max_attempts: 1, attempts_used: 0, memory: emptyMemory(),
    recruiter_status: "to_review", recruiter_rating: null, is_favorite: false, next_action: null,
    created_at: minutesAgo(20), started_at: null, completed_at: null,
  });
}

function addDaysIso(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

// ---------------------------------------------------------------------------
// Accounts and agencies
// ---------------------------------------------------------------------------

/** The recruiter with these credentials, or null. */
export async function authenticate(email: string, password: string): Promise<Recruiter | null> {
  const recruiter = db().recruiters.find((r) => sameEmail(r.email, email));
  return recruiter && verifyPassword(password, recruiter.password_hash) ? publicRecruiter(recruiter) : null;
}

/** The demo agency's account, for one-click access. */
export async function demoRecruiter(): Promise<Recruiter | null> {
  const recruiter = db().recruiters.find((r) => sameEmail(r.email, DEMO_ACCOUNT.email));
  return recruiter ? publicRecruiter(recruiter) : null;
}

export async function getRecruiter(id: string): Promise<Recruiter | null> {
  const recruiter = db().recruiters.find((r) => r.id === id);
  return recruiter ? publicRecruiter(recruiter) : null;
}

export async function getAgency(id: string): Promise<Agency | null> {
  const agency = db().agencies.find((a) => a.id === id);
  return agency ? clone(normalizeAgency(agency)) : null;
}

/** Creates an agency and its first recruiter. Returns null when the email is already taken. */
export async function createAgencyWithRecruiter(input: {
  agencyName: string; fullName: string; email: string; password: string;
}): Promise<Recruiter | null> {
  const store = db();
  if (store.recruiters.some((r) => sameEmail(r.email, input.email))) return null;
  const t = now();
  const recruiterId = randomUUID();
  const agency: Agency = {
    id: randomUUID(),
    name: input.agencyName.trim(),
    interviewer: defaultInterviewer(),
    branding: defaultBranding(),
    created_by: recruiterId,
    created_at: t,
  };
  const recruiter: StoredRecruiter = {
    id: recruiterId,
    agency_id: agency.id,
    full_name: input.fullName.trim(),
    email: input.email.trim().toLowerCase(),
    role: "owner",
    password_hash: hashPassword(input.password),
    created_at: t,
  };
  store.agencies.push(agency);
  store.recruiters.push(recruiter);
  save();
  await syncPromptPackJobs(agency.id, agency.name);
  return publicRecruiter(recruiter);
}

/** Owner (or workspace admin) changes a teammate's role. */
export async function updateAgencyRecruiterRole(input: {
  agencyId: string;
  actorId: string;
  targetId: string;
  role: RecruiterRole;
}): Promise<UpdateRecruiterRoleResult> {
  const store = db();
  const agency = store.agencies.find((a) => a.id === input.agencyId);
  if (!agency) return "not_found";
  const members = store.recruiters.filter((r) => r.agency_id === input.agencyId);
  const actor = members.find((r) => r.id === input.actorId);
  const target = members.find((r) => r.id === input.targetId);
  if (!actor || !target) return "not_found";

  const allowed = canSetRecruiterRole({
    actorId: actor.id,
    actorRole: withRole(actor.role),
    targetId: target.id,
    targetRole: withRole(target.role),
    newRole: input.role,
    adminId: agencyAdminId(agency, members),
    ownerCount: members.filter((r) => withRole(r.role) === "owner").length,
  });
  if (!allowed) return "forbidden";

  target.role = input.role;
  save();
  return "ok";
}

const INVITE_TTL_MS = 7 * 24 * 60 * 60_000;

export async function listAgencyRecruiters(agencyId: string): Promise<Recruiter[]> {
  return db()
    .recruiters.filter((r) => r.agency_id === agencyId)
    .map(publicRecruiter)
    .sort((a, b) => a.full_name.localeCompare(b.full_name, "fr"));
}

export async function listAgencyInvites(agencyId: string): Promise<AgencyInvite[]> {
  return db()
    .agency_invites.filter((i) => i.agency_id === agencyId && !i.accepted_at)
    .map(clone)
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export async function getAgencyInviteByToken(token: string): Promise<(AgencyInvite & { agency_name: string }) | null> {
  const invite = db().agency_invites.find((i) => i.token === token);
  if (!invite || invite.accepted_at) return null;
  if (Date.parse(invite.expires_at) < Date.now()) return null;
  const agency = db().agencies.find((a) => a.id === invite.agency_id);
  if (!agency) return null;
  return { ...clone(invite), agency_name: agency.name };
}

/** Creates (or refreshes) a pending member invite. Null when email already belongs to the agency. */
export async function createAgencyInvite(input: {
  agencyId: string;
  email: string;
  invitedBy: string;
}): Promise<AgencyInvite | null> {
  const store = db();
  const email = input.email.trim().toLowerCase();
  // One email = one recruiter account globally (Auth uniqueness).
  if (store.recruiters.some((r) => sameEmail(r.email, email))) return null;

  const existing = store.agency_invites.find(
    (i) => i.agency_id === input.agencyId && sameEmail(i.email, email) && !i.accepted_at,
  );
  const t = now();
  const expires = new Date(Date.now() + INVITE_TTL_MS).toISOString();
  if (existing) {
    existing.token = newToken();
    existing.invited_by = input.invitedBy;
    existing.created_at = t;
    existing.expires_at = expires;
    save();
    return clone(existing);
  }

  const invite: AgencyInvite = {
    id: randomUUID(),
    agency_id: input.agencyId,
    email,
    role: "member",
    token: newToken(),
    invited_by: input.invitedBy,
    created_at: t,
    expires_at: expires,
    accepted_at: null,
  };
  store.agency_invites.push(invite);
  save();
  return clone(invite);
}

/** Accepts a team invite: creates the member account in the inviter's agency. */
export async function acceptAgencyInvite(input: {
  token: string;
  fullName: string;
  password: string;
}): Promise<Recruiter | null> {
  const store = db();
  const invite = store.agency_invites.find((i) => i.token === input.token);
  if (!invite || invite.accepted_at) return null;
  if (Date.parse(invite.expires_at) < Date.now()) return null;
  if (store.recruiters.some((r) => sameEmail(r.email, invite.email))) return null;

  const t = now();
  const recruiter: StoredRecruiter = {
    id: randomUUID(),
    agency_id: invite.agency_id,
    full_name: input.fullName.trim(),
    email: invite.email,
    role: "member",
    password_hash: hashPassword(input.password),
    created_at: t,
  };
  invite.accepted_at = t;
  store.recruiters.push(recruiter);
  save();
  return publicRecruiter(recruiter);
}

export async function revokeAgencyInvite(agencyId: string, inviteId: string): Promise<boolean> {
  const store = db();
  const before = store.agency_invites.length;
  store.agency_invites = store.agency_invites.filter(
    (i) => !(i.id === inviteId && i.agency_id === agencyId && !i.accepted_at),
  );
  if (store.agency_invites.length === before) return false;
  save();
  return true;
}

export async function createSupportTicket(input: {
  agencyId: string;
  recruiterId: string;
  category: SupportTicketCategory;
  subject: string;
  message: string;
}): Promise<SupportTicket> {
  const ticket: SupportTicket = {
    id: randomUUID(),
    agency_id: input.agencyId,
    recruiter_id: input.recruiterId,
    category: input.category,
    subject: input.subject.trim(),
    message: input.message.trim(),
    status: "open",
    created_at: now(),
    closed_at: null,
    closure_message: null,
  };
  db().support_tickets.push(ticket);
  save();
  return clone(ticket);
}

export async function listSupportTicketsForRecruiter(recruiterId: string): Promise<SupportTicket[]> {
  return db()
    .support_tickets.filter((t) => t.recruiter_id === recruiterId)
    .map(clone)
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export async function listAllSupportTickets(): Promise<SupportTicketAdminRow[]> {
  const store = db();
  return store.support_tickets
    .map((t) => {
      const agency = store.agencies.find((a) => a.id === t.agency_id);
      const recruiter = store.recruiters.find((r) => r.id === t.recruiter_id);
      return {
        ...clone(t),
        agency_name: agency?.name ?? "—",
        recruiter_name: recruiter?.full_name ?? "—",
        recruiter_email: recruiter?.email ?? "—",
      };
    })
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export async function closeSupportTicket(
  ticketId: string,
  closureMessage: string | null,
): Promise<SupportTicket | null> {
  const ticket = db().support_tickets.find((t) => t.id === ticketId);
  if (!ticket || ticket.status === "closed") return null;
  ticket.status = "closed";
  ticket.closed_at = now();
  ticket.closure_message = closureMessage?.trim() || null;
  save();
  return clone(ticket);
}

/** Syncs prompt-pack postes; drops legacy + duplicates. */
export async function ensureStarterJobs(agencyId: string): Promise<void> {
  const agency = await getAgency(agencyId);
  if (!agency) return;
  const removedIds = db()
    .jobs.filter((j) => j.agency_id === agencyId && isLegacyStarterJob(j))
    .map((j) => j.id);
  if (removedIds.length) await deleteJobs(agencyId, removedIds);
  await syncPromptPackJobs(agency.id, agency.name);
}

async function syncPromptPackJobs(agencyId: string, agencyName: string): Promise<void> {
  await runPromptPackSync(agencyId, agencyName, { listJobs, upsertJob, deleteJobs });
}

async function deleteJobs(agencyId: string, jobIds: string[]): Promise<void> {
  if (!jobIds.length) return;
  const drop = new Set(jobIds);
  const store = db();
  store.jobs = store.jobs.filter((j) => !(j.agency_id === agencyId && drop.has(j.id)));
  store.interview_configs = store.interview_configs.filter((c) => !(c.agency_id === agencyId && drop.has(c.job_id)));
  store.sessions = store.sessions.filter((s) => !(s.agency_id === agencyId && drop.has(s.job_id)));
  store.recordings = store.recordings.filter((r) => !(r.agency_id === agencyId && drop.has(r.job_id)));
  store.interview_reviews = store.interview_reviews.filter((r) => store.sessions.some((s) => s.id === r.session_id));
  // The candidates stay, with the title of the job.
  for (const a of store.applications) if (a.job_id && drop.has(a.job_id)) a.job_id = null;
  save();
}

export async function updateAgency(agencyId: string, patch: { name: string }): Promise<Agency | null> {
  const agency = db().agencies.find((a) => a.id === agencyId);
  if (!agency) return null;
  agency.name = patch.name.trim();
  // Job sheets carry the agency name the interviewer says out loud: keep them in step.
  for (const job of db().jobs) if (job.agency_id === agencyId) job.facts = { ...job.facts, agency: agency.name };
  save();
  return clone(normalizeAgency(agency));
}

export async function updateInterviewer(agencyId: string, settings: InterviewerSettings): Promise<Agency | null> {
  const agency = db().agencies.find((a) => a.id === agencyId);
  if (!agency) return null;
  agency.interviewer = { ...settings, persona_name: settings.persona_name.trim() || DEFAULT_PERSONA };
  save();
  return clone(normalizeAgency(agency));
}

export async function updateAgencyBranding(agencyId: string, branding: AgencyBranding): Promise<Agency | null> {
  const agency = db().agencies.find((a) => a.id === agencyId);
  if (!agency) return null;
  agency.branding = { ...defaultBranding(), ...branding };
  save();
  return clone(normalizeAgency(agency));
}

// ---------------------------------------------------------------------------
// Jobs (always scoped by agency)
// ---------------------------------------------------------------------------

export async function listJobs(agencyId: string): Promise<Job[]> {
  return clone(db().jobs.filter((j) => j.agency_id === agencyId).sort((a, b) => b.created_at.localeCompare(a.created_at)));
}

export async function getJob(agencyId: string, id: string): Promise<Job | null> {
  return clone(db().jobs.find((j) => j.id === id && j.agency_id === agencyId) ?? null);
}

export async function upsertJob(
  agencyId: string,
  input: { id?: string; facts: JobFacts; status?: JobStatus; create?: boolean },
): Promise<Job | null> {
  const store = db();
  const t = now();
  if (input.id) {
    const existing = store.jobs.find((j) => j.id === input.id && j.agency_id === agencyId);
    if (existing) {
      existing.facts = input.facts;
      existing.title = input.facts.job_title;
      existing.location = input.facts.location ?? "";
      existing.status = input.status ?? existing.status;
      existing.updated_at = t;
      save();
      return clone(existing);
    }
    if (!input.create) return null;
  }
  const job: Job = {
    id: input.id ?? randomUUID(), agency_id: agencyId, title: input.facts.job_title, location: input.facts.location ?? "",
    status: input.status ?? "open", facts: input.facts, created_at: t, updated_at: t,
  };
  store.jobs.push(job);
  store.interview_configs.push(newConfig(job));
  save();
  return clone(job);
}

export async function setJobStatus(agencyId: string, id: string, status: JobStatus): Promise<Job | null> {
  const job = db().jobs.find((j) => j.id === id && j.agency_id === agencyId);
  if (!job) return null;
  job.status = status;
  job.updated_at = now();
  save();
  return clone(job);
}

/** Upserts a demo-agency job from a scenario pack entry (or the legacy demo job). */
export async function ensureDemoScenarioJob(scenarioId?: string | null): Promise<Job | null> {
  const store = db();
  if (!store.agencies.some((a) => a.id === DEMO_IDS.agency)) return null;
  const scenario = scenarioId ? requireScenario(scenarioId) : null;
  const ids = scenario ? scenarioResourceIds(scenario.id) : { job: DEMO_IDS.job, config: DEMO_IDS.config };
  const facts: JobFacts = scenario ? scenarioToJobFacts(scenario) : getDemoJobFacts();
  const t = now();
  let job = store.jobs.find((j) => j.id === ids.job);
  if (!job) {
    job = {
      id: ids.job, agency_id: DEMO_IDS.agency, title: facts.job_title, location: facts.location ?? "",
      status: "open", facts, created_at: t, updated_at: t,
    };
    store.jobs.push(job);
  } else {
    job.title = facts.job_title;
    job.location = facts.location ?? "";
    job.status = "open";
    job.facts = facts;
    job.updated_at = t;
  }
  let config = store.interview_configs.find((c) => c.id === ids.config || c.job_id === ids.job);
  if (!config) {
    config = { ...newConfig(job), id: ids.config, job_id: ids.job };
    store.interview_configs.push(config);
  } else {
    config.job_id = ids.job;
    config.ai_disclosure = AI_DISCLOSURE_TEMPLATE;
  }
  save();
  return clone(job);
}

/** The job behind the public "try it" page: the demo agency's first open job. */
export async function publicDemoJob(): Promise<Job | null> {
  const ensured = await ensureDemoScenarioJob(null);
  if (ensured) return ensured;
  const store = db();
  // Stores saved before the stable ids: the demo agency is the demo account's.
  const agencyId = store.agencies.some((a) => a.id === DEMO_IDS.agency)
    ? DEMO_IDS.agency
    : store.recruiters.find((r) => sameEmail(r.email, DEMO_ACCOUNT.email))?.agency_id;
  const open = store.jobs.filter((j) => j.agency_id === agencyId && j.status === "open");
  return clone(open.find((j) => j.id === DEMO_IDS.job) ?? open[0] ?? null);
}

// ---------------------------------------------------------------------------
// Interviews, recruiter side (scoped by agency)
// ---------------------------------------------------------------------------

function insertSession(
  job: Job,
  input: {
    label?: string; email?: string | null; candidate?: CandidateIdentity; invited?: boolean; maxAttempts?: number;
    applicationId?: string; expiresAt?: string;
  } = {},
): InterviewSession | null {
  const store = db();
  const config = store.interview_configs.find((c) => c.job_id === job.id);
  if (!config) return null;
  const email = input.email?.trim().toLowerCase() || null;
  const label = input.label?.trim() || email || "Candidat anonyme";
  const maxAttempts = Math.min(5, Math.max(1, input.maxAttempts ?? 1));
  const t = now();
  const session: InterviewSession = {
    id: randomUUID(), agency_id: job.agency_id, job_id: job.id, interview_config_id: config.id,
    token: newToken(), candidate_label: label, candidate_email: email,
    ...identityColumns(input.candidate),
    ...linkColumns({ application_id: input.applicationId, expires_at: input.expiresAt }),
    invited_at: input.invited ? t : null, is_synthetic: false,
    status: "created", mode: null, engine: null, end_reason: null, live_starts: 0,
    max_attempts: maxAttempts, attempts_used: 0, memory: emptyMemory(),
    recruiter_status: "to_review", recruiter_rating: null, is_favorite: false, next_action: null,
    created_at: t, started_at: null, completed_at: null,
  };
  store.sessions.push(session);
  save();
  return clone(session);
}

/** New interview link for a job of this agency. Only open jobs accept new interviews. */
export async function createSession(
  agencyId: string,
  input: {
    jobId: string; candidateEmail?: string; candidateLabel?: string; candidate?: CandidateIdentity; maxAttempts?: number;
    applicationId?: string; expiresAt?: string;
  },
): Promise<InterviewSession | null> {
  const job = db().jobs.find((j) => j.id === input.jobId && j.agency_id === agencyId);
  if (!job || job.status !== "open") return null;
  return insertSession(job, {
    label: input.candidateLabel,
    email: input.candidateEmail,
    candidate: input.candidate,
    invited: Boolean(input.candidateEmail),
    maxAttempts: input.maxAttempts,
    applicationId: input.applicationId,
    expiresAt: input.expiresAt,
  });
}

/** Called from the public demo's Server Action: the visitor's browser keeps a copy (serverless hosts). */
export async function createPublicDemoSession(scenarioId?: string | null): Promise<InterviewSession | null> {
  const demo = await ensureDemoScenarioJob(scenarioId);
  const job = demo && db().jobs.find((j) => j.id === demo.id);
  const label = scenarioId ? `Essai · ${requireScenario(scenarioId).name}` : "Essai public";
  const session = job ? insertSession(job, { label }) : null;
  if (session) await rememberForCandidate(session.token);
  return session;
}

export async function listSessions(agencyId: string, filter: { jobId?: string } = {}): Promise<InterviewSession[]> {
  return clone(
    db().sessions
      .filter((s) => s.agency_id === agencyId && (!filter.jobId || s.job_id === filter.jobId))
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .map(normalizeSession),
  );
}

export async function getSession(agencyId: string, id: string): Promise<InterviewSession | null> {
  const row = db().sessions.find((s) => s.id === id && s.agency_id === agencyId);
  return row ? clone(normalizeSession(row)) : null;
}

export type SessionReviewPatch = {
  recruiter_status?: InterviewSession["recruiter_status"];
  recruiter_rating?: number | null;
  is_favorite?: boolean;
  next_action?: InterviewSession["next_action"];
};

/** Updates recruiter review fields for an interview in this agency. */
export async function updateSessionReview(
  agencyId: string,
  id: string,
  patch: SessionReviewPatch,
): Promise<InterviewSession | null> {
  const store = db();
  const session = store.sessions.find((s) => s.id === id && s.agency_id === agencyId);
  if (!session) return null;
  if (patch.recruiter_status !== undefined) session.recruiter_status = patch.recruiter_status;
  if (patch.recruiter_rating !== undefined) session.recruiter_rating = patch.recruiter_rating;
  if (patch.is_favorite !== undefined) session.is_favorite = patch.is_favorite;
  if (patch.next_action !== undefined) session.next_action = patch.next_action;
  save();
  return clone(session);
}

/** Deletes an interview with its transcript and report (the candidate's data is gone for good). */
export async function deleteSession(agencyId: string, id: string): Promise<boolean> {
  const store = db();
  const index = store.sessions.findIndex((s) => s.id === id && s.agency_id === agencyId);
  if (index < 0) return false;
  store.sessions.splice(index, 1);
  store.transcripts = store.transcripts.filter((t) => t.session_id !== id);
  store.reports = store.reports.filter((r) => r.session_id !== id);
  store.recordings = store.recordings.filter((r) => r.session_id !== id);
  store.recording_consents = store.recording_consents.filter((c) => c.session_id !== id);
  store.tavus_conversations = store.tavus_conversations.filter((c) => c.session_id !== id);
  store.interview_reviews = store.interview_reviews.filter((r) => r.session_id !== id);
  save();
  return true;
}

export async function getTranscript(sessionId: string, attemptNumber?: number): Promise<TranscriptTurn[]> {
  return clone(
    db()
      .transcripts
      .filter((t) => t.session_id === sessionId && (attemptNumber == null || (t.attempt_number ?? 1) === attemptNumber))
      .map(withTiming)
      .sort((a, b) => (a.attempt_number ?? 1) - (b.attempt_number ?? 1) || a.seq - b.seq),
  );
}

export async function listReports(sessionId: string): Promise<Report[]> {
  return clone(
    db()
      .reports
      .filter((r) => r.session_id === sessionId)
      .map((r) => ({ ...r, attempt_number: r.attempt_number ?? 1, analysis: r.analysis ?? null }))
      .sort((a, b) => a.attempt_number - b.attempt_number),
  );
}

export async function getReport(sessionId: string, attemptNumber?: number): Promise<Report | null> {
  const rows = await listReports(sessionId);
  if (attemptNumber != null) return rows.find((r) => r.attempt_number === attemptNumber) ?? null;
  return rows.at(-1) ?? null;
}

// ---------------------------------------------------------------------------
// Interviews, candidate side (reached by the unguessable link token)
// ---------------------------------------------------------------------------

/** True when this instance cannot keep data between requests (serverless): the candidate cookie takes over. */
const memoryOnly = () => {
  db();
  return g.__recruitaiDb?.memoryOnly === true;
};

/** Puts the candidate's own copy of the interview back into this instance's memory, when it was lost. */
async function recallFromCandidate(token: string): Promise<InterviewSession | null> {
  if (!memoryOnly()) return null;
  const bag = await readDurableBag();
  if (!bag || bag.session.token !== token) return null;
  const store = db();
  const job = store.jobs.find((j) => j.id === bag.session.job_id && j.agency_id === bag.session.agency_id);
  if (!job || !store.interview_configs.some((c) => c.id === bag.session.interview_config_id)) return null;
  const index = store.sessions.findIndex((s) => s.id === bag.session.id);
  // The recruiter's side decides until when the link works, not the copy held by the browser.
  if (index >= 0) store.sessions[index] = { ...bag.session, ...linkColumns(store.sessions[index]) };
  else store.sessions.push(bag.session);
  for (const turn of bag.transcripts) {
    if (turn.session_id === bag.session.id && !store.transcripts.some((t) => t.id === turn.id)) store.transcripts.push(turn);
  }
  return store.sessions.find((s) => s.id === bag.session.id) ?? null;
}

/** Hands the candidate an up-to-date signed copy of the interview (serverless hosts only). */
async function rememberForCandidate(token: string): Promise<void> {
  if (!memoryOnly()) return;
  const store = db();
  const session = store.sessions.find((s) => s.token === token);
  if (!session) return;
  const transcripts = store.transcripts.filter((t) => t.session_id === session.id).sort((a, b) => a.seq - b.seq);
  await writeDurableBag({ session: clone(session), transcripts: clone(transcripts) });
}

/**
 * The live row for a candidate link. On serverless hosts the candidate's cookie holds the latest
 * copy (another instance may have moved the interview on since this one last saw it), so it wins.
 */
async function liveSession(token: string): Promise<InterviewSession | null> {
  if (memoryOnly()) await recallFromCandidate(token);
  return db().sessions.find((s) => s.token === token) ?? null;
}

export async function getSessionByToken(token: string): Promise<InterviewSession | null> {
  const session = await liveSession(token);
  return session ? clone(normalizeSession(session)) : null;
}

/** Everything the candidate flow needs about a session, read in one go. */
export async function getSessionContext(token: string): Promise<SessionContext | null> {
  const store = db();
  const session = await liveSession(token);
  const job = session && store.jobs.find((j) => j.id === session.job_id);
  const agency = session && store.agencies.find((a) => a.id === session.agency_id);
  const config = session && store.interview_configs.find((c) => c.id === session.interview_config_id);
  if (!session || !job || !agency || !config) return null;
  return clone({ session, job, brief: jobBrief(job), agency: normalizeAgency(agency), config });
}

/** Marks the call as started and counts the start. Returns the number of starts so far. */
export async function markStarted(token: string, mode: InterviewMode, engine: InterviewEngineKind): Promise<number> {
  const session = await liveSession(token);
  if (!session) return 0;
  if (session.status === "completed") {
    if (session.attempts_used >= session.max_attempts) return session.live_starts;
    session.end_reason = null;
    session.completed_at = null;
    session.memory = emptyMemory();
    session.started_at = now();
    session.live_starts = 1;
  } else {
    session.started_at ??= now();
    session.live_starts += 1;
  }
  session.status = "in_progress";
  session.mode = mode;
  session.engine = engine;
  save();
  await rememberForCandidate(token);
  return session.live_starts;
}

export async function recordFact(token: string, input: FactInput): Promise<CandidateMemory | null> {
  const store = db();
  const session = await liveSession(token);
  if (!session) return null;
  const job = store.jobs.find((j) => j.id === session.job_id);
  session.memory = applyFact(session.memory, input, job?.facts.working_hours ?? []);
  save();
  await rememberForCandidate(token);
  return clone(session.memory);
}

export async function appendTranscript(
  token: string,
  turns: { role: TranscriptRole; text: string }[],
  conversationId?: string,
): Promise<number> {
  const store = db();
  const session = await liveSession(token);
  if (!session) return 0;
  const attemptNumber = Math.min(session.max_attempts, Math.max(1, session.attempts_used + 1));
  let seq = store.transcripts.filter(
    (t) => t.session_id === session.id && (t.attempt_number ?? 1) === attemptNumber,
  ).length;
  for (const turn of turns) {
    store.transcripts.push({
      id: randomUUID(),
      session_id: session.id,
      agency_id: session.agency_id,
      attempt_number: attemptNumber,
      seq: ++seq,
      role: turn.role,
      text: turn.text,
      created_at: now(),
      ...UNTIMED,
      conversation_id: conversationId ?? null,
    });
  }
  save();
  await rememberForCandidate(token);
  return seq;
}

/** Closes the current attempt and builds its factual report. Idempotent per attempt. */
export async function completeSession(token: string, reason: EndReason, usedMode?: InterviewMode): Promise<Report | null> {
  const store = db();
  const session = await liveSession(token);
  const job = session && store.jobs.find((j) => j.id === session.job_id);
  if (!session || !job) return null;
  const attemptNumber = Math.min(session.max_attempts, Math.max(1, session.attempts_used + 1));
  const existing = store.reports.find((r) => r.session_id === session.id && (r.attempt_number ?? 1) === attemptNumber);
  if (existing) {
    session.attempts_used = Math.max(session.attempts_used, attemptNumber);
    session.status = "completed";
    session.completed_at ??= now();
    session.end_reason ??= reason;
    save();
    return clone({ ...existing, attempt_number: existing.attempt_number ?? attemptNumber });
  }

  // The browser reports what actually ran (the video may have fallen back to audio).
  if (usedMode && session.mode) session.mode = usedMode;
  session.status = "completed";
  session.completed_at = now();
  session.end_reason = reason;
  session.attempts_used = attemptNumber;
  const turns = store.transcripts.filter(
    (t) => t.session_id === session.id && (t.attempt_number ?? 1) === attemptNumber,
  );
  const { content, memory, fromTranscript } = await buildReportWithTranscriptEnrichment({
    session,
    job: jobBrief(job),
    turns,
    endReason: reason,
    transcriptTurns: turns.length,
  });
  if (fromTranscript) session.memory = memory;
  const report: Report = {
    id: randomUUID(),
    session_id: session.id,
    agency_id: session.agency_id,
    attempt_number: attemptNumber,
    created_at: now(),
    content,
    analysis: null,
  };
  store.reports.push(report);
  save();
  await rememberForCandidate(token);
  return clone(report);
}

/** Backfill empty factual reports from transcript (Gemini). */
export async function enrichSparseSessionReports(agencyId: string, sessionId: string): Promise<number> {
  const store = db();
  const session = store.sessions.find((s) => s.id === sessionId && s.agency_id === agencyId);
  const job = session && store.jobs.find((j) => j.id === session.job_id);
  if (!session || !job) return 0;
  const brief = jobBrief(job);
  let updated = 0;

  for (const report of store.reports.filter((r) => r.session_id === sessionId)) {
    const attempt = report.attempt_number ?? 1;
    const turns = store.transcripts.filter(
      (t) => t.session_id === sessionId && (t.attempt_number ?? 1) === attempt,
    );
    const filled = await fillEmptyReport(session, brief, { ...report, attempt_number: attempt }, turns);
    if (!filled) continue;
    report.content = filled.content;
    if (filled.sessionMemory) session.memory = filled.sessionMemory;
    updated += 1;
  }

  if (updated > 0) save();
  return updated;
}
