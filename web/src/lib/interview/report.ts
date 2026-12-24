import type { CandidateMemory, Fact } from "@/lib/interview/memory";
import { missingFields } from "@/lib/interview/memory";
import { formatEur } from "@/lib/format";
import { formatFrDate, isIsoDate, knownSalary, knownText, type JobBrief } from "@/lib/job";

// Factual report only. No score, no ranking, no recommendation: those fields exist so it is explicit they are empty.

export interface ReportFact {
  raw: string;
  normalized: string | null;
}

export interface InterviewReport {
  version: 2;
  generated_at: string;
  session_id: string;
  candidate_label: string;
  is_synthetic: boolean;
  mode: "audio" | "avatar" | null;
  /** "demo" = scripted engine with the browser's voice, used when no voice model is configured. */
  engine: "gemini" | "demo" | null;
  /** "left" = the candidate hung up before the interviewer closed the interview. */
  end_reason: "completed" | "left" | null;
  duration_seconds: number | null;
  /** The job sheet on the day of the interview. null, or an empty list: the sheet did not say. */
  job: {
    agency: string; title: string; location: string | null; start_date: string | null; working_hours: string[];
    salary_gross_hourly_eur: number | null;
    /** The salary as the agency wrote it. Absent from the reports written before it was kept. */
    salary_note?: string | null;
  };
  declared: {
    name: ReportFact | null;
    experience_sector: ReportFact[];
    experience_tasks: ReportFact[];
    availability: ReportFact | null;
    shift_preference: ReportFact | null;
    salary_expectation: ReportFact | null;
    candidate_questions: ReportFact[];
  };
  /** Neutral differences between what was declared and the job sheet, for the human reader. */
  points_to_review: string[];
  not_collected: string[];
  transcript_turns: number;
  scoring: null;
  ranking: null;
  hiring_recommendation: null;
  notice: string;
}

const toFact = (f: Fact): ReportFact => ({ raw: f.raw, normalized: f.normalized });

/** Reports written when a missing salary was stored as 1 €/h: the stand-ins and the sentence about them go away. */
export function readReport(content: InterviewReport): InterviewReport {
  const { job } = content;
  if (!job) return content;
  const salary = knownSalary(job.salary_gross_hourly_eur);
  return {
    ...content,
    job: {
      ...job,
      location: knownText(job.location),
      working_hours: (job.working_hours ?? []).filter(knownText),
      salary_gross_hourly_eur: salary,
      salary_note: knownText(job.salary_note),
    },
    points_to_review: salary
      ? content.points_to_review
      : content.points_to_review.filter((point) => !point.includes("Salaire de la fiche :")),
  };
}

/** True when the factual section has almost nothing useful (typical Tavus tool gap). */
export function reportDeclaredEmpty(report: InterviewReport): boolean {
  const d = report.declared;
  return (
    !d.name &&
    d.experience_sector.length === 0 &&
    d.experience_tasks.length === 0 &&
    !d.availability &&
    !d.shift_preference &&
    !d.salary_expectation
  );
}

export function buildReport(input: {
  sessionId: string;
  candidateLabel: string;
  isSynthetic: boolean;
  mode: "audio" | "avatar" | null;
  engine?: "gemini" | "demo" | null;
  endReason?: "completed" | "left" | null;
  durationSeconds?: number | null;
  job: JobBrief;
  memory: CandidateMemory;
  transcriptTurns: number;
  /** Facts filled from transcript via Gemini when live tools did not record them. */
  fromTranscript?: boolean;
  now?: Date;
}): InterviewReport {
  const { job, memory } = input;
  const points: string[] = [];

  const availability = memory.availability?.normalized;
  if (availability && isIsoDate(availability) && job.start_date && availability > job.start_date) {
    points.push(
      `Disponibilité déclarée à partir du ${formatFrDate(availability)}, après le début de mission (${job.start_date_fr}).`,
    );
  }
  const salary = Number(memory.salary_expectation?.normalized);
  if (memory.salary_expectation?.normalized && job.salary_gross_hourly_eur && salary !== job.salary_gross_hourly_eur) {
    points.push(
      `Attente salariale déclarée : ${formatEur(salary)} brut/h. Salaire de la fiche : ${formatEur(job.salary_gross_hourly_eur)} brut/h.`,
    );
  }
  if (memory.shift_preference?.normalized === "aucun") {
    points.push("Le candidat a déclaré qu'aucun des créneaux proposés ne lui convient.");
  }
  if (memory.candidate_question.length) {
    points.push("Le candidat a posé des questions : à relire.");
  }
  if (input.endReason === "left") {
    points.push("Le candidat a quitté l'entretien avant la clôture : le recueil peut être incomplet.");
  }

  return {
    version: 2,
    generated_at: (input.now ?? new Date()).toISOString(),
    session_id: input.sessionId,
    candidate_label: input.candidateLabel,
    is_synthetic: input.isSynthetic,
    mode: input.mode,
    engine: input.engine ?? null,
    end_reason: input.endReason ?? null,
    duration_seconds: input.durationSeconds ?? null,
    job: {
      agency: job.agency,
      title: job.job_title,
      location: job.location,
      start_date: job.start_date,
      working_hours: job.working_hours,
      salary_gross_hourly_eur: job.salary_gross_hourly_eur,
      salary_note: job.salary_note,
    },
    declared: {
      name: memory.name ? toFact(memory.name) : null,
      experience_sector: memory.experience_sector.map(toFact),
      experience_tasks: memory.experience_tasks.map(toFact),
      availability: memory.availability ? toFact(memory.availability) : null,
      shift_preference: memory.shift_preference ? toFact(memory.shift_preference) : null,
      salary_expectation: memory.salary_expectation ? toFact(memory.salary_expectation) : null,
      candidate_questions: memory.candidate_question.map(toFact),
    },
    points_to_review: points,
    // Without slots on the sheet, there was no preference to collect.
    not_collected: missingFields(memory).filter((f) => f !== "shift_preference" || job.working_hours.length > 0),
    transcript_turns: input.transcriptTurns,
    scoring: null,
    ranking: null,
    hiring_recommendation: null,
    notice: input.fromTranscript
      ? "Compte rendu factuel extrait de la transcription (déclarations du candidat). Aucun score, classement ou recommandation d'embauche : la décision revient à un recruteur humain."
      : "Compte rendu factuel généré à partir des déclarations du candidat. Aucun score, classement ou recommandation d'embauche : la décision revient à un recruteur humain.",
  };
}
