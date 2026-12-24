import { getDemoJobFacts, type JobBrief, type JobFacts } from "@/lib/job";
import { generatedPack } from "@/lib/prompt-packs/generated";

/**
 * Catalog of interview system-prompt packs.
 * Each pack becomes a row in `jobs` (Postes) and drives the interviewer instruction.
 * Markdown sections live in `bot/interview_config/` (assembled at session start).
 */
export type PromptPackMeta = {
  /** Canonical id stored on job.facts.scenario_id / prompt_pack_id */
  id: string;
  /** Accepted aliases (legacy scenario JSON ids, etc.) */
  aliases: string[];
  /** List / fiche title */
  title: string;
  location: string;
  agencyLabel: string;
  /** Opening spoken once; `{persona}` replaced at session start */
  openingTemplate: string;
  /** Subjects that the analysis looks for. They match the interview objectives of the pack. */
  keyPoints: string[];
  /** Set for a job created by an agency: its sheet, which the base rules are completed with. */
  jobSheet?: string;
};

export const PROMPT_PACKS: PromptPackMeta[] = [
  {
    id: "fideliance_collaborateur_comptable",
    aliases: ["fideliance-comptable"],
    title: "Collaborateur Comptable H/F",
    location: "Baulne (91)",
    agencyLabel: "Fideliance",
    openingTemplate:
      "Bonjour. Je suis {persona}, une intelligence artificielle, et je conduis au nom de Fideliance " +
      "votre premier entretien pour le poste de collaborateur comptable à Baulne. " +
      "Je vous remercie de votre disponibilité. Comment souhaitez-vous que je m’adresse à vous ?",
    keyPoints: [
      "Motivation pour le poste", "Formation en comptabilité", "Expérience en structure comparable",
      "Relation client", "Rigueur et organisation", "Pack Office", "CEGID", "Disponibilité",
    ],
  },
];

const byId = new Map<string, PromptPackMeta>();
for (const pack of PROMPT_PACKS) {
  byId.set(pack.id, pack);
  for (const a of pack.aliases) byId.set(a, pack);
}

export function listPromptPacks(): PromptPackMeta[] {
  return PROMPT_PACKS;
}

export function getPromptPack(id: string | null | undefined): PromptPackMeta | undefined {
  if (!id) return undefined;
  return byId.get(id);
}

/** The pack that drives the interviews of a job, or undefined for the built-in prompt. */
export function jobPack(job: JobBrief): PromptPackMeta | undefined {
  if (job.job_origin === "brief_import") return generatedPack(job);
  return getPromptPack(job.prompt_pack_id ?? job.scenario_id);
}

export function resolvePromptPackId(scenarioId: string | null | undefined): string | undefined {
  return getPromptPack(scenarioId)?.id;
}

export function isPromptPackJob(job: { facts: { scenario_id?: string; prompt_pack_id?: string } }): boolean {
  const id = job.facts.prompt_pack_id ?? job.facts.scenario_id;
  return Boolean(getPromptPack(id));
}

/** JobFacts used to seed / refresh the Postes row for a pack. */
export function promptPackJobFacts(pack: PromptPackMeta, agencyName: string): JobFacts {
  const base = getDemoJobFacts();
  return {
    ...base,
    agency: agencyName || pack.agencyLabel,
    job_title: pack.title,
    location: pack.location,
    scenario_id: pack.id,
    prompt_pack_id: pack.id,
  };
}

export function packOpeningLine(pack: PromptPackMeta, persona: string): string {
  return pack.openingTemplate.replaceAll("{persona}", persona.trim() || "Audrey");
}
