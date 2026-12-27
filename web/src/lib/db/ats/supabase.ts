import "server-only";
import {
  DuplicateEmailError, type Application, type AtsStore, type Candidate, type CandidateCv,
} from "@/lib/db/ats/types";
import { supabaseAdmin } from "@/lib/db/client";
import { normalizeSession } from "@/lib/db/helpers";
import type { InterviewSession } from "@/lib/db/types";

const sb = () => supabaseAdmin();
/** Supabase never returns more rows than this at once. */
const PAGE = 1000;
/** The ids travel in the address of the request, whose length is limited. */
const IDS_PER_REQUEST = 100;
/** A file key is three times longer than an id. */
const KEYS_PER_REQUEST = 30;
const DUPLICATE = "23505";

const toErase = (before: string) => `last_contact_at.lt."${before}",erasing_at.not.is.null`;

type Failure = { message: string; code?: string };

function check<T>(result: { data: T; error: Failure | null }): T {
  if (result.error) throw new Error(result.error.message);
  return result.data;
}

function checkEmail<T>(result: { data: T; error: Failure | null }): T {
  if (result.error?.code === DUPLICATE) throw new DuplicateEmailError(result.error.message);
  return check(result);
}

async function pages<T>(page: (from: number, to: number) => PromiseLike<{ data: unknown; error: Failure | null }>) {
  const all: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const rows = check(await page(from, from + PAGE - 1)) as T[];
    all.push(...rows);
    if (rows.length < PAGE) return all;
  }
}

/** Reads the rows of many ids, a few requests at the same time. */
async function byIds<T>(
  ids: string[],
  page: (ids: string[], from: number, to: number) => PromiseLike<{ data: unknown; error: Failure | null }>,
  perRequest = IDS_PER_REQUEST,
): Promise<T[]> {
  const unique = [...new Set(ids)];
  const chunks = Array.from({ length: Math.ceil(unique.length / perRequest) }, (_, i) =>
    unique.slice(i * perRequest, (i + 1) * perRequest));
  return (await Promise.all(chunks.map((chunk) => pages<T>((from, to) => page(chunk, from, to))))).flat();
}

const newest = (a: string, b: string) => Date.parse(b) - Date.parse(a);
const newestFirst = (a: { created_at: string }, b: { created_at: string }) => newest(a.created_at, b.created_at);

export const supabaseAts: AtsStore = {
  async createCandidate(input) {
    return checkEmail(await sb().from("candidates").insert(input).select("*").single()) as Candidate;
  },
  async getCandidate(agencyId, id) {
    return check(
      await sb().from("candidates").select("*").eq("id", id).eq("agency_id", agencyId).maybeSingle(),
    ) as Candidate | null;
  },
  async findCandidateByEmail(agencyId, email) {
    return check(
      await sb().from("candidates").select("*").eq("agency_id", agencyId).eq("email", email.toLowerCase()).maybeSingle(),
    ) as Candidate | null;
  },
  async listCandidates(agencyId, { archived, ids } = {}) {
    const query = () => {
      const q = sb().from("candidates").select("*").eq("agency_id", agencyId);
      if (archived === undefined) return q;
      return archived ? q.not("archived_at", "is", null) : q.is("archived_at", null);
    };
    if (!ids) {
      return pages<Candidate>((from, to) =>
        query().order("last_contact_at", { ascending: false }).order("id").range(from, to));
    }
    const rows = await byIds<Candidate>(ids, (chunk, from, to) => query().in("id", chunk).order("id").range(from, to));
    return rows.sort((a, b) => newest(a.last_contact_at, b.last_contact_at));
  },
  async updateCandidate(agencyId, id, patch) {
    return checkEmail(
      await sb().from("candidates").update(patch)
        .eq("id", id).eq("agency_id", agencyId).is("erasing_at", null).select("*").maybeSingle(),
    ) as Candidate | null;
  },
  async fillCandidate(agencyId, id, details) {
    // One request per detail: each one is written only if the database still has nothing there.
    const given = Object.entries(details).filter(([, value]) => value !== null && value !== undefined);
    const results = await Promise.all(given.map(([key, value]) =>
      sb().from("candidates").update({ [key]: value })
        .eq("id", id).eq("agency_id", agencyId).is("erasing_at", null).is(key, null)));
    results.forEach(checkEmail);
  },
  async startErasing(agencyId, id, before) {
    const q = sb().from("candidates").update({ erasing_at: new Date().toISOString() }).eq("id", id).eq("agency_id", agencyId);
    return check(await (before ? q.or(toErase(before)) : q).select("*").maybeSingle()) as Candidate | null;
  },
  async deleteCandidate(agencyId, id) {
    const rows = check(await sb().from("candidates").delete().eq("id", id).eq("agency_id", agencyId).select("id"));
    return rows!.length > 0;
  },
  async listCandidatesToErase(before, limit) {
    return check(
      await sb().from("candidates").select("*").or(toErase(before)).order("last_contact_at").limit(limit),
    ) as Candidate[];
  },

  async addCv(input) {
    return check(await sb().from("candidate_cvs").insert(input).select("*").single()) as CandidateCv;
  },
  async deleteCv(agencyId, id) {
    check(await sb().from("candidate_cvs").delete().eq("id", id).eq("agency_id", agencyId));
  },
  async listCvs(agencyId, candidateIds) {
    const rows = await byIds<CandidateCv>(candidateIds, (chunk, from, to) =>
      sb().from("candidate_cvs").select("*").eq("agency_id", agencyId).in("candidate_id", chunk).order("id").range(from, to));
    return rows.sort(newestFirst);
  },
  async knownCvFiles(keys) {
    const rows = await byIds<{ file_key: string }>(keys, (chunk, from, to) =>
      sb().from("candidate_cvs").select("file_key").in("file_key", chunk).order("id").range(from, to), KEYS_PER_REQUEST);
    return new Set(rows.map((row) => row.file_key));
  },

  async createApplication(input) {
    const { data, error } = await sb().from("applications").insert(input).select("*").single();
    if (!error) return data as Application;
    if (error.code !== DUPLICATE) throw new Error(error.message);
    const q = sb().from("applications").select("*").eq("agency_id", input.agency_id).eq("candidate_id", input.candidate_id);
    return check(
      await (input.job_id ? q.eq("job_id", input.job_id) : q.is("job_id", null).is("job_title", null)).single(),
    ) as Application;
  },
  async getApplication(agencyId, id) {
    return check(
      await sb().from("applications").select("*").eq("id", id).eq("agency_id", agencyId).maybeSingle(),
    ) as Application | null;
  },
  async listApplications(agencyId, filter) {
    const query = () => sb().from("applications").select("*").eq("agency_id", agencyId);
    const rows =
      "candidateIds" in filter
        ? await byIds<Application>(filter.candidateIds, (chunk, from, to) =>
            query().in("candidate_id", chunk).order("id").range(from, to))
        : await pages<Application>((from, to) => {
            const q = "jobId" in filter ? query().eq("job_id", filter.jobId) : query().is("job_id", null).is("job_title", null);
            return q.order("id").range(from, to);
          });
    return rows.sort(newestFirst);
  },
  async updateApplication(agencyId, id, patch, onlyFrom) {
    const q = sb().from("applications").update(patch).eq("id", id).eq("agency_id", agencyId);
    return check(await (onlyFrom ? q.eq("stage", onlyFrom) : q).select("*").maybeSingle()) as Application | null;
  },

  async listSessionsOfApplications(agencyId, applicationIds) {
    const rows = await byIds<InterviewSession>(applicationIds, (chunk, from, to) =>
      sb().from("sessions").select("*").eq("agency_id", agencyId).in("application_id", chunk).order("id").range(from, to));
    return rows.map(normalizeSession).sort(newestFirst);
  },
  async listSessionsWithoutRecord(agencyId, email) {
    // Old rows may have capitals. In a pattern, these characters mean something else.
    const pattern = email.replace(/[\\%_]/g, "\\$&");
    const rows = await pages<InterviewSession>((from, to) =>
      sb().from("sessions").select("*").eq("agency_id", agencyId).is("application_id", null)
        .ilike("candidate_email", pattern).order("id").range(from, to));
    return rows.map(normalizeSession).filter((s) => s.candidate_email?.toLowerCase() === email);
  },
  async listOldSessionsWithoutRecord(before, limit) {
    const rows = check(
      await sb().from("sessions").select("*").is("application_id", null).eq("is_synthetic", false).lt("created_at", before)
        .or(`started_at.is.null,started_at.lt."${before}"`).or(`completed_at.is.null,completed_at.lt."${before}"`)
        .order("created_at").limit(limit),
    ) as InterviewSession[];
    return rows.map(normalizeSession);
  },
  async updateLink(agencyId, sessionId, patch) {
    const row = check(
      await sb().from("sessions").update(patch).eq("id", sessionId).eq("agency_id", agencyId).select("*").maybeSingle(),
    ) as InterviewSession | null;
    return row && normalizeSession(row);
  },
  async linkSession(agencyId, sessionId, applicationId) {
    const row = check(
      await sb().from("sessions").update({ application_id: applicationId })
        .eq("id", sessionId).eq("agency_id", agencyId).is("application_id", null).select("*").maybeSingle(),
    ) as InterviewSession | null;
    return row && normalizeSession(row);
  },
};
