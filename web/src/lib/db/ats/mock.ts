import "server-only";
import { normalizeSession } from "@/lib/db/helpers";
import { mockDb, saveMockDb } from "@/lib/db/mock";
import { DuplicateEmailError, type Application, type ApplicationFilter, type AtsStore } from "@/lib/db/ats/types";

const clone = <T>(value: T): T => structuredClone(value);
const newestFirst = (a: { created_at: string }, b: { created_at: string }) => b.created_at.localeCompare(a.created_at);

const matches = (a: Application, filter: ApplicationFilter) => {
  if ("jobId" in filter) return a.job_id === filter.jobId;
  if ("candidateIds" in filter) return filter.candidateIds.includes(a.candidate_id);
  return a.job_id === null && a.job_title === null;
};

function refuseDuplicate(agencyId: string, email: string | null | undefined, exceptId?: string) {
  const taken = email && mockDb().candidates.some((c) => c.agency_id === agencyId && c.email === email && c.id !== exceptId);
  if (taken) throw new DuplicateEmailError(email);
}

export const mockAts: AtsStore = {
  async createCandidate(input) {
    refuseDuplicate(input.agency_id, input.email);
    mockDb().candidates.push(clone(input));
    saveMockDb();
    return clone(input);
  },
  async getCandidate(agencyId, id) {
    return clone(mockDb().candidates.find((c) => c.id === id && c.agency_id === agencyId) ?? null);
  },
  async findCandidateByEmail(agencyId, email) {
    return clone(mockDb().candidates.find((c) => c.agency_id === agencyId && c.email === email.toLowerCase()) ?? null);
  },
  async listCandidates(agencyId, { archived, ids } = {}) {
    const wanted = ids && new Set(ids);
    return clone(
      mockDb().candidates
        .filter((c) =>
          c.agency_id === agencyId && (!wanted || wanted.has(c.id)) &&
          (archived === undefined || Boolean(c.archived_at) === archived))
        .sort((a, b) => b.last_contact_at.localeCompare(a.last_contact_at)),
    );
  },
  async updateCandidate(agencyId, id, patch) {
    const row = mockDb().candidates.find((c) => c.id === id && c.agency_id === agencyId);
    if (!row || row.erasing_at) return null;
    refuseDuplicate(agencyId, patch.email, id);
    Object.assign(row, patch);
    saveMockDb();
    return clone(row);
  },
  async fillCandidate(agencyId, id, details) {
    const row = mockDb().candidates.find((c) => c.id === id && c.agency_id === agencyId);
    if (!row || row.erasing_at) return;
    const missing = Object.entries(details).filter(([key]) => row[key as keyof typeof details] === null);
    const filled = Object.fromEntries(missing) as typeof details;
    if (filled.email) refuseDuplicate(agencyId, filled.email);
    Object.assign(row, filled);
    saveMockDb();
  },
  async startErasing(agencyId, id, before) {
    const row = mockDb().candidates.find((c) => c.id === id && c.agency_id === agencyId);
    if (!row || (before && !row.erasing_at && row.last_contact_at >= before)) return null;
    row.erasing_at ??= new Date().toISOString();
    saveMockDb();
    return clone(row);
  },
  async deleteCandidate(agencyId, id) {
    const store = mockDb();
    const index = store.candidates.findIndex((c) => c.id === id && c.agency_id === agencyId);
    if (index < 0) return false;
    store.candidates.splice(index, 1);
    store.candidate_cvs = store.candidate_cvs.filter((cv) => cv.candidate_id !== id);
    const gone = new Set(store.applications.filter((a) => a.candidate_id === id).map((a) => a.id));
    store.applications = store.applications.filter((a) => !gone.has(a.id));
    for (const s of store.sessions) if (s.application_id && gone.has(s.application_id)) s.application_id = null;
    saveMockDb();
    return true;
  },
  async listCandidatesToErase(before, limit) {
    return clone(
      mockDb().candidates
        .filter((c) => c.last_contact_at < before || c.erasing_at)
        .sort((a, b) => a.last_contact_at.localeCompare(b.last_contact_at))
        .slice(0, limit),
    );
  },

  async addCv(input) {
    const store = mockDb();
    if (!store.candidates.some((c) => c.id === input.candidate_id)) throw new Error("Unknown candidate");
    store.candidate_cvs.push(clone(input));
    saveMockDb();
    return clone(input);
  },
  async deleteCv(agencyId, id) {
    const store = mockDb();
    store.candidate_cvs = store.candidate_cvs.filter((cv) => cv.id !== id || cv.agency_id !== agencyId);
    saveMockDb();
  },
  async listCvs(agencyId, candidateIds) {
    const wanted = new Set(candidateIds);
    return clone(
      mockDb().candidate_cvs.filter((cv) => cv.agency_id === agencyId && wanted.has(cv.candidate_id)).sort(newestFirst),
    );
  },
  async knownCvFiles(keys) {
    const known = new Set(mockDb().candidate_cvs.map((cv) => cv.file_key));
    return new Set(keys.filter((key) => known.has(key)));
  },

  async createApplication(input) {
    const store = mockDb();
    if (!store.candidates.some((c) => c.id === input.candidate_id)) throw new Error("Unknown candidate");
    const existing = store.applications.find(
      (a) =>
        a.candidate_id === input.candidate_id && a.job_id === input.job_id &&
        (input.job_id !== null || a.job_title === null),
    );
    if (existing) return clone(existing);
    store.applications.push(clone(input));
    saveMockDb();
    return clone(input);
  },
  async getApplication(agencyId, id) {
    return clone(mockDb().applications.find((a) => a.id === id && a.agency_id === agencyId) ?? null);
  },
  async listApplications(agencyId, filter) {
    return clone(
      mockDb().applications.filter((a) => a.agency_id === agencyId && matches(a, filter)).sort(newestFirst),
    );
  },
  async updateApplication(agencyId, id, patch, onlyFrom) {
    const row = mockDb().applications.find((a) => a.id === id && a.agency_id === agencyId);
    if (!row || (onlyFrom && row.stage !== onlyFrom)) return null;
    Object.assign(row, clone(patch));
    saveMockDb();
    return clone(row);
  },

  async listSessionsOfApplications(agencyId, applicationIds) {
    const wanted = new Set(applicationIds);
    return clone(
      mockDb().sessions
        .filter((s) => s.agency_id === agencyId && s.application_id && wanted.has(s.application_id))
        .sort(newestFirst)
        .map(normalizeSession),
    );
  },
  async listSessionsWithoutRecord(agencyId, email) {
    return clone(
      mockDb().sessions
        .map(normalizeSession)
        .filter((s) => s.agency_id === agencyId && !s.application_id && s.candidate_email?.toLowerCase() === email),
    );
  },
  async listOldSessionsWithoutRecord(before, limit) {
    return clone(
      mockDb().sessions
        .map(normalizeSession)
        .filter((s) => !s.application_id && !s.is_synthetic &&
          [s.created_at, s.started_at, s.completed_at].every((t) => !t || t < before))
        .sort((a, b) => a.created_at.localeCompare(b.created_at))
        .slice(0, limit),
    );
  },
  async updateLink(agencyId, sessionId, patch) {
    const row = mockDb().sessions.find((s) => s.id === sessionId && s.agency_id === agencyId);
    if (!row) return null;
    Object.assign(row, patch);
    saveMockDb();
    return clone(normalizeSession(row));
  },
  async linkSession(agencyId, sessionId, applicationId) {
    const row = mockDb().sessions.find((s) => s.id === sessionId && s.agency_id === agencyId);
    if (!row || row.application_id) return null;
    row.application_id = applicationId;
    saveMockDb();
    return clone(normalizeSession(row));
  },
};
