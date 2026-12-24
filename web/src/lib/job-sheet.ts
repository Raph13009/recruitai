import { formatEur } from "@/lib/format";
import type { JobBrief } from "@/lib/job";

/** The salary as it can be shown or spoken, or null when the agency did not give it. */
export function jobSalary(job: JobBrief): string | null {
  if (job.salary_note) return job.salary_note;
  return job.salary_gross_hourly_eur ? `${formatEur(job.salary_gross_hourly_eur)} brut de l'heure` : null;
}

/** [label, value, what to call it when it is missing] */
function sheetRows(job: JobBrief): [string, string | null, string?][] {
  return [
    ["Agence", job.agency],
    ["Poste", job.job_title],
    ["Lieu", job.location, "le lieu de travail"],
    ["Contrat", job.contract, "le type de contrat"],
    ["Début", job.start_date_fr && `le ${job.start_date_fr}`, "la date de début"],
    ["Tâches", job.tasks, "les missions"],
    ["Horaires possibles", job.working_hours.join(" ou ") || null, "les horaires"],
    ["Salaire", jobSalary(job), "le salaire"],
    ["Expérience", job.experience, "l'expérience attendue"],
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
