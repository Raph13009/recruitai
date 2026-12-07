import { toJobBrief, type JobBrief } from "@/lib/job";
import { findLabPipecatVoice } from "@/lib/pipecat/voices";
import type { LabPreference } from "@/lib/tavus/lab";

/** Token used by client engines for lab API paths (`/api/lab/...`). Never a DB session. */
export const LAB_SESSION_TOKEN = "lab";

/** Fixed fiche for Reference / generic Lab audio tests. */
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

/** Fideliance pilot fiche for RecruitAI V1 (facts in bot/interview_config/job_context.md). */
export function labFidelianceJobBrief(): JobBrief {
  return toJobBrief({
    agency: "Fideliance",
    job_title: "Collaborateur Comptable H/F",
    location: "Baulne (91)",
    contract: "Non précisé dans la fiche",
    // Placeholder only for JobBrief schema — never invent a salary in the interview.
    salary_gross_hourly_eur: 1,
    salary_note: "Non renseigné dans la fiche — ne pas inventer.",
    working_hours: ["selon organisation du site"],
    tasks:
      "Production comptable, relation client, révision, déclarations, organisation des dossiers (voir fiche).",
    experience: "Bac+3 comptabilité · première expérience structure similaire · CEGID un plus.",
    start_date_rule: "next_monday",
    disclaimer: "Scénario Lab FIDELIANCE — Collaborateur Comptable. Rien n’est sauvegardé.",
    interview_mode: "interim",
    scenario_id: "fideliance_collaborateur_comptable",
  });
}

export function labJobBriefForPreference(pref: LabPreference): JobBrief {
  return pref.engine === "pipecat_recruitai_v1" ? labFidelianceJobBrief() : labJobBrief();
}

/** Persona for the Lab: Audrey on RecruitAI V1, else selected TTS voice name. */
export function labPersona(pref: LabPreference): string {
  if (pref.engine === "pipecat_recruitai_v1") return "Audrey";
  return findLabPipecatVoice(pref.voiceId).name;
}
