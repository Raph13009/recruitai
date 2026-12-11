import { toJobBrief, type JobFacts } from "@/lib/job";

/** Logistics-style fiche for unit tests of the scripted demo engine (shifts + salaire). */
export const TEST_LOGISTICS_FACTS: JobFacts = {
  agency: "Interim Express",
  job_title: "Agent de quai / manutentionnaire",
  location: "Lyon",
  contract: "Mission temporaire de 2 semaines, renouvelable",
  salary_gross_hourly_eur: 12.5,
  salary_note: "12,50 € brut de l'heure, hors éventuelles indemnités légales applicables",
  working_hours: ["6:00–13:00", "13:00–20:00"],
  tasks: "Chargement, déchargement et tri de colis",
  experience: "Débutants acceptés",
  start_date_rule: "next_monday",
  disclaimer: "Toutes les informations de ce poste sont fictives.",
  interview_mode: "interim",
};

export function testLogisticsBrief(today = "2026-11-17") {
  return toJobBrief(TEST_LOGISTICS_FACTS, today);
}
