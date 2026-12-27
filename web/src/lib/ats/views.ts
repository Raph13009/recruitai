// What the screens receive. No I/O here: shared by the server and the browser.
import type { LinkState, Stage } from "@/lib/ats/stages";
import type { Candidate, CvMatch, CvProfile } from "@/lib/db/ats/types";
import type { SessionStatus } from "@/lib/db/types";
import type { CriterionLevel } from "@/lib/interview/criteria";

/** Short reading of a finished interview, for the candidate file. Null until the interview has started. */
export type InterviewPreview =
  | { state: "waiting" | "incomplete"; text: string; facts: string[] }
  | {
      state: "ready";
      text: string;
      criteria: { label: string; level: CriterionLevel }[];
      checks: string[];
    };

export interface LinkView {
  sessionId: string;
  url: string;
  state: LinkState;
  status: SessionStatus;
  endedEarly: boolean;
  createdAt: string;
  expiresAt: string | null;
  attemptsUsed: number;
  maxAttempts: number;
  preview: InterviewPreview | null;
}

/** « no_cv », « no_job » (spontaneous or deleted job) and « failed » explain why there is no level. */
export type MatchView =
  | { state: "ready"; match: CvMatch; stale: boolean }
  | { state: "no_cv" | "no_job" | "pending" | "failed" };

export type CandidateView = Pick<Candidate, "id" | "email" | "phone" | "civility" | "first_name" | "last_name"> & {
  /** Name, else e-mail, else « Candidat sans nom ». */
  label: string;
  archived: boolean;
  lastContactAt: string;
};

export interface BoardCard {
  applicationId: string;
  jobId: string | null;
  /** Job title, or « Candidatures spontanées ». */
  jobTitle: string;
  jobOpen: boolean;
  stage: Stage;
  createdAt: string;
  candidate: CandidateView;
  match: MatchView;
  /** Newest link for this job. */
  link: LinkView | null;
}

export interface CandidateFile {
  candidate: CandidateView;
  cv: { id: string; filename: string; hasFile: boolean; addedAt: string; profile: CvProfile } | null;
  applications: {
    applicationId: string;
    jobId: string | null;
    /** « Candidatures spontanées » without a job. */
    jobTitle: string;
    jobOpen: boolean;
    stage: Stage;
    match: MatchView;
    links: LinkView[];
  }[];
}

/** Result of one imported file. */
export interface ImportResult {
  /**
   * « incomplete »: created without an e-mail. « merged »: the CV was added to an existing candidate. When it was sent
   * for this candidate, `message` says if its e-mail differs from the record.
   */
  status: "created" | "merged" | "incomplete" | "failed";
  candidateId?: string;
  label?: string;
  /** French sentence for the recruiter. */
  message: string;
}

export interface ActionResult {
  ok: boolean;
  error?: string;
}
