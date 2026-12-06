import { LAB_ELEVENLABS_VOICES } from "@/lib/elevenlabs/voices";
import { toJobBrief, type JobBrief } from "@/lib/job";
import { SANDBOX_AVATAR } from "@/lib/liveavatar/sandbox";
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

/** Persona for the Lab = voice / avatar name, never agency Settings. */
export function labPersona(pref: LabPreference): string {
  if (pref.voiceProvider === "elevenlabs" && pref.voiceId) {
    const v = LAB_ELEVENLABS_VOICES.find((x) => x.id === pref.voiceId);
    if (v) return v.name;
  }
  if (pref.voiceProvider === "openai" && pref.voiceId) {
    return pref.voiceId.charAt(0).toUpperCase() + pref.voiceId.slice(1);
  }
  if (pref.voiceProvider === "gemini" && pref.voiceId) return pref.voiceId;
  if (pref.avatarProvider === "liveavatar") return SANDBOX_AVATAR.name;
  if (pref.avatarProvider === "tavus" && pref.avatarId) return "Face Tavus";
  if (pref.voiceProvider === "tavus") return "Tavus";
  return "Camille";
}
