import { formatJobSalary } from "@/lib/format";
import type { JobBrief } from "@/lib/job";

/** The job sheet. What the agency did not give is named once, at the end. */
export function JobFactsList({ brief, without = [] }: { brief: JobBrief; without?: string[] }) {
  const facts: [string, string | null][] = [
    ["Lieu", brief.location],
    ["Contrat", brief.contract],
    ["Début", brief.start_date_fr],
    ["Horaires", brief.working_hours.join(" ou ")],
    ["Salaire", brief.salary_gross_hourly_eur || brief.salary_note ? formatJobSalary(brief) : null],
    ["Tâches", brief.tasks],
    ["Expérience", brief.experience],
  ];
  const shown = facts.filter(([label]) => !without.includes(label));
  const known = shown.filter(([, value]) => value);
  const missing = shown.filter(([, value]) => !value).map(([label]) => label.toLowerCase());
  return (
    <div className="space-y-3 text-sm">
      {known.length > 0 && (
        <dl className="divide-y">
          {known.map(([label, value]) => (
            <div key={label} className="grid grid-cols-[6.5rem_1fr] gap-3 py-2.5">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="[overflow-wrap:anywhere]">{value}</dd>
            </div>
          ))}
        </dl>
      )}
      {missing.length > 0 && (
        <p className="text-muted-foreground">
          Non renseigné : {missing.join(", ")}. L’intervieweur n’en parle pas. Si le candidat pose la question, il répond
          que le recruteur le renseignera.
        </p>
      )}
    </div>
  );
}
