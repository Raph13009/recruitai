import { getDemoJobBrief, type JobBrief } from "@/lib/job";
import { findLabPipecatVoice } from "@/lib/pipecat/voices";
import { LAB_TAVUS_FACES } from "@/lib/tavus/faces-shared";
import type { LabPreference } from "@/lib/tavus/lab";

/** Token used by client engines for lab API paths (`/api/lab/...`). Never a DB session. */
export const LAB_SESSION_TOKEN = "lab";

/** Same Collaborateur Comptable H/F fiche as recruiter posts / demo. */
export function labFidelianceJobBrief(): JobBrief {
  return getDemoJobBrief();
}

/** Lab uses the Fideliance comptable fiche for every mode. */
export function labJobBrief(): JobBrief {
  return labFidelianceJobBrief();
}

export function labJobBriefForPreference(_pref: LabPreference): JobBrief {
  return labFidelianceJobBrief();
}

/** Persona for the Lab: Tavus face name, else Audrey on V1, else TTS voice name. */
export function labPersona(pref: LabPreference): string {
  if (pref.avatarProvider === "tavus" && pref.faceId) {
    const face = LAB_TAVUS_FACES.find((f) => f.id === pref.faceId);
    if (face) return face.name;
  }
  if (pref.engine === "pipecat_recruitai_v1") return "Audrey";
  return findLabPipecatVoice(pref.voiceId).name;
}
