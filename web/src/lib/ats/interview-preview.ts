import type { InterviewPreview } from "@/lib/ats/views";
import type { Report, SessionStatus, TranscriptTurn } from "@/lib/db/types";
import { formatDuration } from "@/lib/format";
import { isStaleAnalysis } from "@/lib/interview/analysis";
import { changedLevel, criterionLabel, type CriteriaReview } from "@/lib/interview/criteria";
import { isIncompleteInterview } from "@/lib/interview/incomplete";
import type { InterviewReport, ReportFact } from "@/lib/interview/report";
import { formatFrDate, isIsoDate } from "@/lib/job";

const SUMMARY_SENTENCES = 2;
const CHECKS = 2;

/** What the recruiter can read on the file without opening the full report. */
export function interviewPreview(input: {
  status: SessionStatus;
  report: Report | null;
  transcript: TranscriptTurn[];
  review?: CriteriaReview;
}): InterviewPreview | null {
  const { status, report, transcript, review } = input;
  if (status === "created") return null;
  if (status === "in_progress" && !report) {
    return { state: "waiting", text: "L’entretien est en cours.", facts: [] };
  }
  if (!report) return { state: "waiting", text: "Le compte rendu arrive.", facts: [] };

  const turns = transcript.filter((turn) => (turn.attempt_number ?? 1) === (report.attempt_number ?? 1));
  const saved = report.analysis;
  const analysis = saved && !isStaleAnalysis(saved, turns) ? saved : null;

  if (analysis) {
    const criteria = (analysis.criteria ?? []).map((criterion) => ({
      label: criterionLabel(criterion.key),
      level: changedLevel(criterion, review) ?? criterion.level,
    }));
    return {
      state: "ready",
      text: previewText(analysis.summary),
      criteria,
      checks: analysis.to_check.map((item) => item.statement).filter(Boolean).slice(0, CHECKS),
    };
  }

  if (isIncompleteInterview(report.content, turns)) {
    return {
      state: "incomplete",
      text: incompleteText(report.content),
      facts: declaredFacts(report.content),
    };
  }

  const recent = Date.now() - Date.parse(report.created_at) < 15 * 60_000;
  return {
    state: "waiting",
    text: recent ? "L’analyse arrive quelques minutes après l’entretien." : "Pas d’analyse pour cet entretien.",
    facts: declaredFacts(report.content),
  };
}

/** The first sentence often only repeats the job already named on the file. */
function previewText(summary: string[]): string {
  const useful = summary.length > 1 && /postule pour le poste/i.test(summary[0]) ? summary.slice(1) : summary;
  return useful.slice(0, SUMMARY_SENTENCES).join(" ");
}

function incompleteText(report: InterviewReport): string {
  const duration = report.duration_seconds !== null ? `L’entretien a duré ${formatDuration(report.duration_seconds)}. ` : "";
  return `${duration}Il s’est arrêté trop tôt pour une analyse.`;
}

/** Declarations already stored on the factual report, so a short interview still has a preview. */
function declaredFacts(report: InterviewReport): string[] {
  const { declared } = report;
  const facts: string[] = [];
  if (declared.name && usable(declared.name.raw) && !/^candidat$/i.test(declared.name.raw.trim())) {
    facts.push(`Nom donné : ${declared.name.raw}`);
  }
  const sector = declared.experience_sector.map((fact) => fact.raw).filter(usable);
  if (sector.length) facts.push(`Expérience : ${sector.join(", ")}`);
  const availability = declared.availability && availabilityText(declared.availability);
  if (availability) facts.push(`Disponibilité : ${availability}`);
  if (declared.salary_expectation && usable(declared.salary_expectation.raw)) {
    facts.push(`Attente salariale : ${declared.salary_expectation.raw}`);
  }
  return facts;
}

const EMPTY = /^(null|n\/a|—|-|non mentionn[ée]e?|non pr[ée]cis[ée]e?)$/i;

function usable(value: string | null | undefined): value is string {
  return Boolean(value && value.trim() && !EMPTY.test(value.trim()));
}

function availabilityText(fact: ReportFact): string | null {
  if (fact.normalized === "immediate") return "immédiate";
  if (fact.normalized && isIsoDate(fact.normalized)) return `à partir du ${formatFrDate(fact.normalized)}`;
  return null;
}
