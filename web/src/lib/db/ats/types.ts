import type { Stage } from "@/lib/ats/stages";
import type { InterviewSession, Timestamp, Uuid } from "@/lib/db/types";
import type { CandidateIdentity } from "@/lib/interview/greeting";

export interface Candidate extends CandidateIdentity {
  id: Uuid;
  agency_id: Uuid;
  /** Lower case, unique in the agency. null: the record is « À compléter ». */
  email: string | null;
  phone: string | null;
  created_at: Timestamp;
  last_contact_at: Timestamp;
  archived_at: Timestamp | null;
  /** Set when the erasure starts, for good: nothing may be added to the record any more. */
  erasing_at: Timestamp | null;
}

/** Professional content of a CV. Never the photo, age, nationality, address or family situation. */
export interface CvProfile {
  experiences: { title: string; company: string | null; period: string | null; description: string | null }[];
  education: { title: string; school: string | null; year: string | null }[];
  skills: string[];
  languages: string[];
}

export interface CandidateCv {
  id: Uuid;
  agency_id: Uuid;
  candidate_id: Uuid;
  filename: string;
  size_bytes: number;
  file_key: string | null;
  /** The name read in the CV, which can differ from the record. It is hidden from the matching. */
  first_name: string | null;
  last_name: string | null;
  profile: CvProfile;
  created_at: Timestamp;
}

export const MATCH_LEVELS = ["strong", "medium", "weak"] as const;
export type MatchLevel = (typeof MATCH_LEVELS)[number];

/** How a CV fits a job. An aid for a person: it never moves an application and has no number. */
export interface CvMatch {
  version: 1;
  level: MatchLevel;
  /** `evidence` is what the CV says. */
  matches: { criterion: string; evidence: string }[];
  to_check: string[];
  cv_id: Uuid;
  /** updated_at of the job that was compared: a later change makes the match stale. */
  job_updated_at: Timestamp;
  generated_at: Timestamp;
}

export interface Application {
  id: Uuid;
  agency_id: Uuid;
  candidate_id: Uuid;
  /** null once the job is deleted, or for a spontaneous application (then job_title is null too). */
  job_id: Uuid | null;
  job_title: string | null;
  stage: Stage;
  match: CvMatch | null;
  /** Set while a match is computed. Too old: the computation died. */
  match_started_at: Timestamp | null;
  created_at: Timestamp;
  stage_changed_at: Timestamp;
}

export type CandidatePatch = Partial<Omit<Candidate, "id" | "agency_id" | "created_at" | "erasing_at">>;
export type CandidateDetails = CandidateIdentity & Pick<Candidate, "email" | "phone">;

/** `spontaneous`: the applications without any job. */
export type ApplicationFilter = { jobId: Uuid } | { candidateIds: Uuid[] } | { spontaneous: true };

/** Data of the candidates. Every method is scoped by agency and throws on a database error. */
export interface AtsStore {
  /** Throws DuplicateEmailError when the agency already has this e-mail. */
  createCandidate(input: Candidate): Promise<Candidate>;
  getCandidate(agencyId: string, id: string): Promise<Candidate | null>;
  findCandidateByEmail(agencyId: string, email: string): Promise<Candidate | null>;
  /** Latest contact first. `ids` limits the list. */
  listCandidates(agencyId: string, filter?: { archived?: boolean; ids?: string[] }): Promise<Candidate[]>;
  /** Returns null, and changes nothing, once the candidate is being erased. */
  updateCandidate(agencyId: string, id: string, patch: CandidatePatch): Promise<Candidate | null>;
  /** Writes each detail only where the record is empty at that moment. Throws DuplicateEmailError like createCandidate. */
  fillCandidate(agencyId: string, id: string, details: Partial<CandidateDetails>): Promise<void>;
  /** Marks the candidate before the erasure. With `before`, returns null if the person was in contact since. */
  startErasing(agencyId: string, id: string, before?: string): Promise<Candidate | null>;
  /** Also deletes the CVs and applications (rows only: files and interviews are the caller's job). */
  deleteCandidate(agencyId: string, id: string): Promise<boolean>;
  /** Every agency, only for the daily cleanup: last contact before this date, or erasure already started. */
  listCandidatesToErase(before: string, limit: number): Promise<Candidate[]>;

  /** Throws when the candidate no longer exists. */
  addCv(input: CandidateCv): Promise<CandidateCv>;
  /** The row only: the file is the caller's job. */
  deleteCv(agencyId: string, id: string): Promise<void>;
  /** Latest first. */
  listCvs(agencyId: string, candidateIds: string[]): Promise<CandidateCv[]>;

  /** Every agency, only for the daily cleanup: those of the given files that a CV still uses. */
  knownCvFiles(keys: string[]): Promise<Set<string>>;

  /** Returns the existing application when the candidate already applied to this job. */
  createApplication(input: Application): Promise<Application>;
  getApplication(agencyId: string, id: string): Promise<Application | null>;
  listApplications(agencyId: string, filter: ApplicationFilter): Promise<Application[]>;
  /** Returns null, and changes nothing, when `onlyFrom` is given and the application is at another stage. */
  updateApplication(
    agencyId: string,
    id: string,
    patch: Partial<Pick<Application, "stage" | "stage_changed_at" | "match" | "match_started_at">>,
    onlyFrom?: Stage,
  ): Promise<Application | null>;

  /** Newest first. */
  listSessionsOfApplications(agencyId: string, applicationIds: string[]): Promise<InterviewSession[]>;
  /** Interviews of this e-mail that belong to no application. */
  listSessionsWithoutRecord(agencyId: string, email: string): Promise<InterviewSession[]>;
  /** Every agency, only for the daily cleanup: interviews without an application and without any activity since. */
  listOldSessionsWithoutRecord(before: string, limit: number): Promise<InterviewSession[]>;
  updateLink(
    agencyId: string, sessionId: string, patch: { expires_at?: string; revoked_at?: string | null },
  ): Promise<InterviewSession | null>;
  /** Attaches an interview that had no candidate. Does nothing if it already belongs to an application. */
  linkSession(agencyId: string, sessionId: string, applicationId: string): Promise<InterviewSession | null>;
}

export class DuplicateEmailError extends Error {}
