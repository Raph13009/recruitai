// Row types matching supabase/migrations/*.sql (shared by the local demo store and the Supabase store).
import type { JobFacts } from "@/lib/job";
import type { Civility } from "@/lib/interview/greeting";
import type { CandidateMemory } from "@/lib/interview/memory";
import type { InterviewAnalysis } from "@/lib/interview/analysis";
import type { CriteriaReview } from "@/lib/interview/criteria";
import type { InterviewReport } from "@/lib/interview/report";
import type { RecruiterSessionStatus, SessionNextAction } from "@/lib/db/session-review";

export type { RecruiterSessionStatus, SessionNextAction };

export type Uuid = string;
export type Timestamp = string; // ISO 8601

/** Who the candidate meets in the video call. One persona per agency in the MVP. */
export interface AgencyBranding {
  logo_url: string | null;
  banner_url: string | null;
  /** #RRGGBB */
  accent_color: string;
}

export interface InterviewerSettings {
  /** First name derived from the selected visio face. */
  persona_name: string;
  /** Legacy audio-fallback voice id (full visio owns TTS). */
  voice: string;
  /** Always true for the integrated visio interviewer. */
  video_enabled: boolean;
  /** Curated visio face id (agency catalog). */
  avatar_id: string | null;
  avatar_name: string | null;
  avatar_preview_url: string | null;
}

export interface Agency {
  id: Uuid;
  name: string;
  interviewer: InterviewerSettings; // jsonb
  branding: AgencyBranding;
  /** Workspace creator — admin who can change every teammate's role. */
  created_by: Uuid | null;
  created_at: Timestamp;
}

/** Owner runs the agency; member only sends interview links. */
export type RecruiterRole = "owner" | "member";

export type UpdateRecruiterRoleResult = "ok" | "forbidden" | "not_found";

export interface Recruiter {
  id: Uuid; // = auth.users.id in Postgres (Supabase Auth holds the password)
  agency_id: Uuid;
  full_name: string;
  email: string;
  role: RecruiterRole;
  created_at: Timestamp;
}

/** Pending or accepted invitation to join an agency as a recruiter. */
export interface AgencyInvite {
  id: Uuid;
  agency_id: Uuid;
  email: string;
  role: "member";
  token: string;
  invited_by: Uuid;
  created_at: Timestamp;
  expires_at: Timestamp;
  accepted_at: Timestamp | null;
}

export type SupportTicketCategory = "bug" | "access" | "question" | "other";
export type SupportTicketStatus = "open" | "closed";

/** Recruiter-submitted support ticket. */
export interface SupportTicket {
  id: Uuid;
  agency_id: Uuid;
  recruiter_id: Uuid;
  category: SupportTicketCategory;
  subject: string;
  message: string;
  status: SupportTicketStatus;
  created_at: Timestamp;
  closed_at: Timestamp | null;
  closure_message: string | null;
}

/** Admin list row with agency + author context. */
export interface SupportTicketAdminRow extends SupportTicket {
  agency_name: string;
  recruiter_name: string;
  recruiter_email: string;
}

export type JobStatus = "draft" | "open" | "closed";

export interface Job {
  id: Uuid;
  agency_id: Uuid;
  title: string;
  /** Empty when the agency did not give it. */
  location: string;
  status: JobStatus;
  facts: JobFacts; // jsonb
  created_at: Timestamp;
  updated_at: Timestamp;
}

export interface InterviewConfig {
  id: Uuid;
  agency_id: Uuid;
  job_id: Uuid;
  language: "fr";
  voice: string;
  ai_disclosure: string;
  created_at: Timestamp;
}

export type SessionStatus = "created" | "in_progress" | "completed";
export type InterviewMode = "audio" | "avatar";
/** "gemini" = real-time voice model. "demo" = scripted engine with the browser's voice (no API key). */
export type InterviewEngineKind = "gemini" | "demo";
/** "completed" = the interviewer closed the interview. "left" = the candidate hung up before the end. */
export type EndReason = "completed" | "left";

export interface InterviewSession {
  id: Uuid;
  agency_id: Uuid;
  job_id: Uuid;
  interview_config_id: Uuid;
  token: string; // unguessable public link token
  candidate_label: string; // free label chosen by the recruiter; no sensitive data
  /** Email used for the invitation (null for synthetic / legacy / public demo). */
  candidate_email: string | null;
  /** How the interviewer addresses the candidate. null when the recruiter did not say. */
  candidate_civility: Civility | null;
  candidate_first_name: string | null;
  candidate_last_name: string | null;
  /** Application that the link belongs to (null for a link without a candidate record). */
  application_id: Uuid | null;
  /** The link cannot start an interview after this date. null: no limit (links older than S4, public demo). */
  expires_at: Timestamp | null;
  /** When a recruiter cancelled the link. */
  revoked_at: Timestamp | null;
  /** When the invitation email was created (null for synthetic / legacy). */
  invited_at: Timestamp | null;
  is_synthetic: boolean;
  status: SessionStatus;
  mode: InterviewMode | null;
  engine: InterviewEngineKind | null;
  end_reason: EndReason | null;
  /** How many times the candidate started (or restarted) the live call. Caps credit usage. */
  live_starts: number;
  /** How many full interview tries this link allows (1–5). */
  max_attempts: number;
  /** How many tries have been consumed (incremented when an interview ends). */
  attempts_used: number;
  memory: CandidateMemory; // jsonb
  /** Manual recruiter workflow status — never set by the AI. */
  recruiter_status: RecruiterSessionStatus;
  /** Manual 1–5 rating assigned by a recruiter. null = not rated. Never set by the AI. */
  recruiter_rating: number | null;
  is_favorite: boolean;
  /** Manual next step chosen by a recruiter. */
  next_action: SessionNextAction | null;
  created_at: Timestamp;
  started_at: Timestamp | null;
  completed_at: Timestamp | null;
}

export type TranscriptRole = "agent" | "candidate";

export interface TranscriptTurn {
  id: Uuid;
  session_id: Uuid;
  agency_id: Uuid;
  /** Which try on this invitation link (1–5). */
  attempt_number: number;
  seq: number;
  role: TranscriptRole;
  text: string; // text only, never audio
  created_at: Timestamp;
  /** Exact start of the turn, when the video service provided it. */
  started_at: Timestamp | null;
  duration_seconds: number | null;
  /** Tavus conversation the turn belongs to (null for the audio engines). */
  conversation_id: string | null;
}

export interface Report {
  id: Uuid;
  session_id: Uuid;
  agency_id: Uuid;
  /** Which try on this invitation link (1–5). */
  attempt_number: number;
  content: InterviewReport; // jsonb
  /** Evidence extracted from the transcript. null until the analysis has run. */
  analysis: InterviewAnalysis | null; // jsonb
  created_at: Timestamp;
}

export type RecordingStatus = "recording" | "processing" | "ready" | "failed" | "deleting" | "deleted";
export type DeletionReason = "expired" | "job_closed" | "manual" | "session_deleted";
export type RecordingMime = "video/mp4" | "video/webm";

/** One recorded part of an interview attempt. A reconnection creates another part. */
export interface InterviewRecording {
  id: Uuid;
  agency_id: Uuid;
  session_id: Uuid;
  job_id: Uuid;
  attempt_number: number;
  part: number;
  status: RecordingStatus;
  mime_type: RecordingMime;
  incomplete: boolean;
  size_bytes: number | null;
  duration_seconds: number | null;
  started_at: Timestamp | null;
  created_at: Timestamp;
  expires_at: Timestamp;
  deleted_at: Timestamp | null;
  deletion_reason: DeletionReason | null;
}

/** The candidate's answer to the recording question, for one attempt. */
export interface RecordingConsent {
  session_id: Uuid;
  agency_id: Uuid;
  attempt_number: number;
  accepted: boolean;
  camera: boolean;
  text_version: string;
  decided_at: Timestamp;
}

export interface TavusConversationLink {
  conversation_id: string;
  session_id: Uuid;
  agency_id: Uuid;
  attempt_number: number;
  created_at: Timestamp;
  transcript_received_at: Timestamp | null;
}

/** What a recruiter added to the analysis of one attempt. Never set by the AI, never shown to the candidate. */
export interface InterviewReview {
  session_id: Uuid;
  agency_id: Uuid;
  attempt_number: number;
  /** Only the levels that a recruiter chose. */
  criteria: CriteriaReview; // jsonb
  notes: string;
  /** Grows with each save of the notes, not with a change of level. 0 = never saved. */
  notes_version: number;
  updated_by: Uuid | null;
  updated_at: Timestamp;
}

/** What the public candidate page is allowed to see. */
export interface CandidateSessionPayload {
  token: string;
  status: SessionStatus;
  /** How many tries this link allows (1–5). */
  max_attempts: number;
  /** How many tries have already been completed. */
  attempts_used: number;
  agency: string;
  job: {
    title: string;
    location: string | null;
    contract: string | null;
    salary_gross_hourly_eur: number | null;
    working_hours: string[];
    tasks: string | null;
    start_date_fr: string | null;
  };
  ai_disclosure: string;
  /** The page must ask whether the candidate accepts a video recording. */
  recording_available: boolean;
  experience: {
    persona_name: string;
    /** Which engine the call will use, decided by the server configuration. */
    engine: InterviewEngineKind;
    /** A video avatar will be attempted (it falls back to audio if the service is unavailable). */
    video: boolean;
    /** The avatar service runs in sandbox: a test face, sessions of about one minute. */
    sandbox: boolean;
  };
  branding: AgencyBranding;
}

/** The signed-in recruiter, as exposed to pages and client components (no secrets). */
export interface CurrentRecruiter {
  id: Uuid;
  full_name: string;
  email: string;
  role: RecruiterRole;
  agency: { id: Uuid; name: string; branding: AgencyBranding };
}
