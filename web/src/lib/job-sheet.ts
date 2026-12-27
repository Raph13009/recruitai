import { formatEur } from "@/lib/format";
import type { JobBrief } from "@/lib/job";

/** The salary the interviewer may say, or null when it is missing or hidden. */
export function jobSalary(job: JobBrief): string | null {
  if (job.salary_hidden) return null;
  if (job.salary_note) return job.salary_note;
  return job.salary_gross_hourly_eur ? `${formatEur(job.salary_gross_hourly_eur)} brut de l'heure` : null;
}

const PAY = /salaire|rémunération|remuneration|\d[\d\s.,]*\s*(?:€|euros?)/i;

/** Removes the pay from a text the interviewer would otherwise read. */
export function withoutSalaryText(value: string | null | undefined, job: JobBrief): string | null {
  const text = value?.trim();
  if (!text) return null;
  if (!job.salary_hidden) return text;
  let next = job.salary_note ? text.split(job.salary_note).join(" ") : text;
  next = next
    .split(/(?<=[.!?\n])/)
    .filter((sentence) => !PAY.test(sentence))
    .join("")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return next || null;
}

/** The job as the interviewer may know it. The recruiter still sees the salary. */
export function forInterviewer(job: JobBrief): JobBrief {
  if (!job.salary_hidden) return job;
  const sections = job.prompt_overrides?.sections;
  return {
    ...job,
    tasks: withoutSalaryText(job.tasks, job),
    experience: withoutSalaryText(job.experience, job),
    prompt_overrides: sections
      ? {
          ...job.prompt_overrides,
          v: 1,
          sections: {
            ...sections,
            objectives: withoutSalaryText(sections.objectives, job) ?? undefined,
            job_context: withoutSalaryText(sections.job_context, job) ?? undefined,
            scenarios: withoutSalaryText(sections.scenarios, job) ?? undefined,
          },
        }
      : job.prompt_overrides,
  };
}

/** [label, value, what to call it when it is missing] */
function sheetRows(job: JobBrief): [string, string | null, string?][] {
  return [
    ["Agence", job.agency],
    ["Poste", job.job_title],
    ["Lieu", job.location, "le lieu de travail"],
    ["Contrat", job.contract, "le type de contrat"],
    ["Début", job.start_date_fr && `le ${job.start_date_fr}`, "la date de début"],
    ["Tâches", withoutSalaryText(job.tasks, job), "les missions"],
    ["Horaires possibles", job.working_hours.join(" ou ") || null, "les horaires"],
    ["Salaire", jobSalary(job), "le salaire"],
    ["Expérience", withoutSalaryText(job.experience, job), "l'expérience attendue"],
  ];
}

/** The job sheet for the interviewer. A missing line is left out, so that it is never read as a value. */
export function jobSheet(job: JobBrief): string {
  return sheetRows(job)
    .filter(([, value]) => value)
    .map(([label, value]) => `${label} : ${value!.replace(/\s+/g, " ")}`)
    .join("\n");
}

/** What the agency did not give: ["le salaire", "les horaires"]. */
export const missingJobInfo = (job: JobBrief): string[] =>
  sheetRows(job).flatMap(([, value, name]) => (!value && name ? [name] : []));

/** Tells the interviewer what it does not know. It goes after the pack, whose text can still name the missing item. */
export function missingInfoNote(job: JobBrief): string {
  const missing = missingJobInfo(job);
  if (!missing.length) return "";
  return `

## Informations absentes de la fiche
La fiche ne donne pas : ${missing.join(", ")}.
Sauf si le contexte du poste le précise, tu n'as pas ces informations. N'en parle jamais de toi-même et ne dis pas que la fiche est incomplète.
Si le candidat pose la question, réponds que tu n'as pas cette information et que le recruteur pourra lui répondre. Ne donne ni estimation, ni fourchette, ni exemple.
Cela n'empêche pas d'interroger le candidat sur ses propres attentes, sa disponibilité et son expérience.`;
}
