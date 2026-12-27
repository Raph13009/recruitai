import { z } from "zod";
import demoJob from "@/data/demo_job.json";
import { MAX_KEY_POINT_LENGTH, MAX_KEY_POINTS } from "@/lib/job-limits";
import { promptOverridesSchema } from "@/lib/prompt-packs/sections";

/** Pack id of the jobs created from a document or a text: our own rules, and the job from its sheet. */
export const GENERATED_PACK_ID = "poste_importe";

/** "Non précisé dans la fiche", "Inconnu": wording that stood for a missing value when every field was mandatory. */
const STAND_IN = /^(non (précisé|renseigné|communiqué|spécifié|mentionné|indiqué)|inconnue?s?\b|à (définir|préciser|déterminer|confirmer)\.?$|(null|n\/?[ac]|-+|\?+)$|selon organisation du site$)/i;

/** The text, or null when it says nothing. */
export function knownText(value: string | null | undefined): string | null {
  const text = value?.trim();
  return text && !STAND_IN.test(text) ? text : null;
}

/** Old rows stored a missing salary as 1 €/h. */
export const knownSalary = (hourly: number | null | undefined): number | null => (hourly && hourly > 1 ? hourly : null);

const optionalText = z.string().nullish().transform((v) => v?.trim() || null);

/** Only the title is mandatory. null, or an empty list, means that the agency did not give the information. */
export const jobFactsSchema = z.object({
  agency: z.string().min(1),
  job_title: z.string().min(1),
  location: optionalText,
  contract: optionalText,
  salary_gross_hourly_eur: z.number().positive().nullish().transform((v) => v ?? null),
  salary_note: optionalText,
  /** The recruiter still sees the salary. The interviewer does not. */
  salary_hidden: z.boolean().optional(),
  working_hours: z.array(z.string().min(1)).nullish().transform((v) => v ?? []),
  tasks: optionalText,
  experience: optionalText,
  start_date_rule: optionalText,
  disclaimer: z.string().default(""),
  /** Demo scenario id when the job comes from recruitai-demo-scenarios. */
  scenario_id: z.string().optional(),
  /** System-prompt pack id (bot/interview_config). Prefer this over scenario_id when set. */
  prompt_pack_id: z.string().optional(),
  /**
   * How the job row was created.
   * `brief_import` = generated from a client brief (texte/PDF); never deleted by pack sync.
   */
  job_origin: z.enum(["brief_import"]).optional(),
  /**
   * Optional per-job overrides of pack sections (versioned).
   * Unknown keys are rejected; empty bodies fall back to the pack default.
   */
  prompt_overrides: promptOverridesSchema.optional(),
  first_question: z.string().optional(),
  job_title_spoken: z.string().optional(),
  /** interim (default) or short_leadership (executive / internal short interview). */
  interview_mode: z.enum(["interim", "short_leadership"]).optional(),
  /** Optional guide questions for short leadership demos (spoken topics, not a rigid script). */
  guide_questions: z.array(z.string().min(1)).optional(),
  /** Subjects that the interviewer must ask about, and that the analysis looks for in the transcript. */
  key_points: z.array(z.string().trim().min(1).max(MAX_KEY_POINT_LENGTH)).min(1).max(MAX_KEY_POINTS).optional(),
});

/** Raw job facts as stored (same shape as data/demo_job.json). */
export type JobFacts = z.infer<typeof jobFactsSchema>;

/** Job facts plus the computed start date. This is the only source the interviewer may answer from. */
export type JobBrief = JobFacts & { start_date: string | null; start_date_fr: string | null };

/**
 * Facts as the rest of the app may use them. Rows written when every field was mandatory hold stand-ins
 * (1 €/h, "Non renseigné", the coming Monday): they become null here, and stay so at the next save.
 */
export function readJobFacts(facts: JobFacts): JobFacts {
  const salary = knownSalary(facts.salary_gross_hourly_eur);
  const oldImport = facts.job_origin === "brief_import" && facts.prompt_pack_id !== GENERATED_PACK_ID;
  // Nobody completed a row that has the stand-in salary, so nobody chose its start date either.
  const neverCompleted = oldImport || (salary === null && Boolean(facts.salary_gross_hourly_eur));
  return {
    ...facts,
    location: knownText(facts.location),
    contract: knownText(facts.contract),
    salary_gross_hourly_eur: salary,
    salary_note: knownText(facts.salary_note),
    working_hours: (facts.working_hours ?? []).filter(knownText),
    tasks: knownText(facts.tasks),
    experience: knownText(facts.experience),
    start_date_rule: neverCompleted && facts.start_date_rule === "next_monday" ? null : knownText(facts.start_date_rule),
    ...(oldImport
      ? {
          prompt_pack_id: GENERATED_PACK_ID,
          scenario_id: undefined,
          // The import used to write a note there, and the job was shown as fictional.
          disclaimer: /fictive?s?\b/i.test(facts.disclaimer ?? "") ? facts.disclaimer : "",
        }
      : {}),
  };
}

export function getDemoJobFacts(): JobFacts {
  return jobFactsSchema.parse(demoJob);
}

const MONTHS_FR = [
  "janvier", "février", "mars", "avril", "mai", "juin",
  "juillet", "août", "septembre", "octobre", "novembre", "décembre",
];

/** Today's date (YYYY-MM-DD) in Paris, independent of the server timezone. */
export function todayInParis(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date());
}

/** Next Monday strictly after today (if today is Monday, +7 days). Same rule as the Python POC. */
export function nextMonday(today: string = todayInParis()): string {
  const [y, m, d] = today.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  const weekday = (date.getUTCDay() + 6) % 7; // Monday = 0
  const days = (7 - weekday) % 7 || 7;
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function formatFrDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return `${d === 1 ? "1er" : d} ${MONTHS_FR[m - 1]} ${y}`;
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** True for a real calendar date written YYYY-MM-DD. */
export function isIsoDate(value: string): boolean {
  if (!ISO_DATE.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

/** `start_date_rule` is either a fixed date (YYYY-MM-DD) or "next_monday" (always the coming Monday). */
export function resolveStartDate(rule: string, today?: string): string {
  return isIsoDate(rule) ? rule : nextMonday(today);
}

export function toJobBrief(raw: JobFacts, today?: string): JobBrief {
  const facts = readJobFacts(raw);
  const start = facts.start_date_rule ? resolveStartDate(facts.start_date_rule, today) : null;
  return { ...facts, start_date: start, start_date_fr: start && formatFrDate(start) };
}

export function getDemoJobBrief(): JobBrief {
  return toJobBrief(getDemoJobFacts());
}
