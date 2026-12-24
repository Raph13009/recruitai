import { z } from "zod";
import fideliance from "@/data/scenarios/fideliance-comptable.json";
import { formatFrDate, getDemoJobFacts, resolveStartDate, type JobFacts } from "@/lib/job";
import {
  listPromptPacks,
  promptPackJobFacts,
  resolvePromptPackId,
  type PromptPackMeta,
} from "@/lib/prompt-packs/registry";
import { createHash } from "node:crypto";

const introductionSchema = z.object({
  job_title_spoken: z.string().min(1),
  first_question: z.string().min(1),
});

const scenarioSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  sector: z.string().min(1),
  agency: z.string().min(1),
  agency_starter: z.boolean().optional(),
  interview_mode: z.enum(["interim", "short_leadership"]).optional(),
  guide_questions: z.array(z.string().min(1)).optional(),
  job_facts: z
    .object({
      position: z.string().min(1),
      city: z.string().min(1),
      contract: z.string().min(1),
      start_date: z.string().min(1),
      gross_hourly_salary_eur: z.number().positive(),
      hours: z.array(z.string().min(1)).min(1),
      duties: z.array(z.string().min(1)).min(1),
      experience: z.string().min(1),
    })
    .passthrough(),
  introduction: introductionSchema,
  fictional_demo: z.literal(true),
  language: z.string().default("fr-FR"),
  desired_duration_minutes: z.number().optional(),
}).passthrough();

export type DemoScenario = z.infer<typeof scenarioSchema>;

/** Stable demo job/config ids (same on every server). */
const SCENARIO_IDS: Record<string, { job: string; config: string }> = {
  "fideliance-comptable": {
    job: "00000000-0000-4000-8000-000000000003",
    config: "00000000-0000-4000-8000-000000000004",
  },
};

export const DEMO_SCENARIOS: DemoScenario[] = [scenarioSchema.parse(fideliance)];

export const DEFAULT_SCENARIO_ID = "fideliance-comptable";

export function getScenario(id: string | null | undefined): DemoScenario | undefined {
  if (!id) return undefined;
  return DEMO_SCENARIOS.find((s) => s.id === id);
}

export function requireScenario(id: string | null | undefined): DemoScenario {
  return getScenario(id) ?? getScenario(DEFAULT_SCENARIO_ID)!;
}

export function scenarioResourceIds(scenarioId: string): { job: string; config: string } {
  return SCENARIO_IDS[scenarioId] ?? SCENARIO_IDS[DEFAULT_SCENARIO_ID];
}

/** JobFacts stored on the session's job, including scenario metadata for the prompt. */
export function scenarioToJobFacts(scenario: DemoScenario): JobFacts & {
  scenario_id: string;
  first_question: string;
  job_title_spoken: string;
} {
  // Canonical fiche = demo_job.json (Fideliance comptable). Scenario supplies spoken intro only.
  const base = getDemoJobFacts();
  return {
    ...base,
    scenario_id: scenario.id,
    first_question: scenario.introduction.first_question,
    job_title_spoken: scenario.introduction.job_title_spoken,
    interview_mode: scenario.interview_mode ?? base.interview_mode ?? "interim",
    guide_questions: scenario.guide_questions,
  };
}

export function scenarioStartDateFr(scenario: DemoScenario): string {
  const rule = scenario.job_facts.start_date;
  return formatFrDate(resolveStartDate(rule === "next_monday" ? "next_monday" : rule));
}

export function listScenarioCards() {
  return DEMO_SCENARIOS.map((s) => ({
    id: s.id,
    name: s.name,
    sector: s.sector,
    city: s.job_facts.city,
    position: s.job_facts.position,
    featured: true,
  }));
}

/** Postes seeded from system-prompt packs (Fideliance Comptable, …). */
export function starterJobFacts(agencyName: string): JobFacts[] {
  return listPromptPacks().map((pack) => promptPackJobFacts(pack, agencyName));
}

/** Stable job UUID per agency + pack — inserts stay idempotent across refreshes. */
export function promptPackJobId(agencyId: string, packId: string): string {
  const bytes = createHash("sha256").update(`recruitai-pack-job:${agencyId}:${packId}`).digest().subarray(0, 16);
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = Buffer.from(bytes).toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

/** True if this job row already represents the given prompt pack. */
export function jobMatchesPromptPack(
  job: { title?: string; facts: { scenario_id?: string; prompt_pack_id?: string; job_title?: string } },
  pack: PromptPackMeta | string,
): boolean {
  const packMeta = typeof pack === "string" ? listPromptPacks().find((p) => p.id === pack) : pack;
  const packId = typeof pack === "string" ? pack : pack.id;
  const resolved = resolvePromptPackId(job.facts.prompt_pack_id ?? job.facts.scenario_id);
  if (resolved === packId) return true;
  if (!packMeta) return false;
  const title = (job.title ?? job.facts.job_title ?? "").trim();
  return title === packMeta.title;
}

/** Old multi-scenario seed packs — purged from Postes on next dashboard load. */
export const LEGACY_STARTER_SCENARIO_IDS = [
  "logistique-urgent",
  "industrie-production",
  "restauration-evenement",
  "btp-second-oeuvre",
  "commerce-rayon",
  "insee-presidence",
] as const;

const LEGACY_TITLES = new Set([
  "Agent de quai / manutentionnaire",
  "Agent de quai",
  "Employé de mise en rayon",
  "Opérateur de production",
  "Serveur / Serveuse événementiel",
  "Ouvrier second œuvre",
  "Président(e) — démonstration courte",
]);

export function isLegacyStarterJob(job: { title: string; facts: { scenario_id?: string; job_origin?: string } }): boolean {
  // An agency can create a job with one of these titles.
  if (job.facts.job_origin === "brief_import") return false;
  const sid = job.facts.scenario_id;
  if (sid && (LEGACY_STARTER_SCENARIO_IDS as readonly string[]).includes(sid)) return true;
  return LEGACY_TITLES.has(job.title);
}
