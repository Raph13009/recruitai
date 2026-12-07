import { toJobBrief, type JobBrief } from "@/lib/job";
import { findLabPipecatVoice } from "@/lib/pipecat/voices";
import type { LabPreference } from "@/lib/tavus/lab";

/** Token used by client engines for lab API paths (`/api/lab/...`). Never a DB session. */
export const LAB_SESSION_TOKEN = "lab";

/** Fixed fiche for lab tests — not tied to any agency job. */
export function labJobBrief(): JobBrief {
  return toJobBrief({
    agency: "Lab RecruitAI",
    job_title: "Employé polyvalent (test Lab)",
    location: "Paris",
    contract: "Intérim",
    salary_gross_hourly_eur: 13.5,
    salary_note: "Salaire de test Lab uniquement.",
    working_hours: ["matin", "après-midi"],
    tasks: "Mise en rayon, accueil, préparation de commandes.",
    experience: "Débutant accepté.",
    start_date_rule: "next_monday",
    disclaimer: "Entretien Lab : rien n’est enregistré ni sauvegardé.",
    interview_mode: "interim",
  });
}

/** Persona for the Lab = selected voice name. */
export function labPersona(pref: LabPreference): string {
  return findLabPipecatVoice(pref.voiceId).name;
}
