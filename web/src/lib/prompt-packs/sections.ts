import { z } from "zod";

/**
 * Fixed assembly contract — same order as bot/interview_config/assemble.py.
 * Never reorder lightly: lower priority number wins on conflict.
 */
export const PROMPT_SECTION_DEFS = [
  {
    key: "guardrails",
    priority: 1,
    file: "guardrails.md",
    label: "Garde-fous",
    description: "Sécurité, légal, ce que l’IA ne doit jamais faire. Priorité max.",
  },
  {
    key: "identity",
    priority: 2,
    file: "identity.md",
    label: "Identité",
    description: "Qui est l’intervieweur et comment elle se présente.",
  },
  {
    key: "personality",
    priority: 3,
    file: "personality.md",
    label: "Personnalité",
    description: "Ton, rythme, style de conversation.",
  },
  {
    key: "interview_flow",
    priority: 4,
    file: "interview_flow.md",
    label: "Déroulement",
    description: "Ordre de l’entretien et gestion des tours de parole.",
  },
  {
    key: "objectives",
    priority: 5,
    file: "objectives.md",
    label: "Objectifs",
    description: "Ce qu’il faut recueillir avant de clôturer.",
  },
  {
    key: "job_context",
    priority: 6,
    file: "job_context.md",
    label: "Contexte poste",
    description: "Faits vérifiés du poste. Seule source pour répondre aux questions métier.",
  },
  {
    key: "scenarios",
    priority: 7,
    file: "scenarios.md",
    label: "Scénarios",
    description: "Cas particuliers et réponses types.",
  },
  {
    key: "closing",
    priority: 8,
    file: "closing.md",
    label: "Clôture",
    description: "Fin d’entretien et formule de sortie.",
  },
] as const;

export type PromptSectionKey = (typeof PROMPT_SECTION_DEFS)[number]["key"];

export const PROMPT_SECTION_KEYS = PROMPT_SECTION_DEFS.map((s) => s.key) as [
  PromptSectionKey,
  ...PromptSectionKey[],
];

const sectionBodySchema = z
  .string()
  .max(80_000, "Section trop longue (80 000 caractères max).")
  .transform((s) => s.replace(/\u0000/g, "").trim());

/** Persisted on job.facts — only known keys, versioned. */
export const promptOverridesSchema = z
  .object({
    v: z.literal(1),
    opening_template: sectionBodySchema.optional(),
    sections: z
      .object({
        guardrails: sectionBodySchema.optional(),
        identity: sectionBodySchema.optional(),
        personality: sectionBodySchema.optional(),
        interview_flow: sectionBodySchema.optional(),
        objectives: sectionBodySchema.optional(),
        job_context: sectionBodySchema.optional(),
        scenarios: sectionBodySchema.optional(),
        closing: sectionBodySchema.optional(),
      })
      .strict()
      .optional(),
  })
  .strict();

export type PromptOverridesV1 = z.infer<typeof promptOverridesSchema>;

/** Drop empty overrides so the pack default is used. */
export function sanitizePromptOverrides(raw: unknown): PromptOverridesV1 | undefined {
  const parsed = promptOverridesSchema.safeParse(raw);
  if (!parsed.success) return undefined;
  const opening = parsed.data.opening_template?.trim() || undefined;
  const sections: NonNullable<PromptOverridesV1["sections"]> = {};
  for (const key of PROMPT_SECTION_KEYS) {
    const body = parsed.data.sections?.[key]?.trim();
    if (body) sections[key] = body;
  }
  const hasSections = Object.keys(sections).length > 0;
  if (!opening && !hasSections) return undefined;
  return {
    v: 1,
    ...(opening ? { opening_template: opening } : {}),
    ...(hasSections ? { sections } : {}),
  };
}

export function sectionDef(key: PromptSectionKey) {
  return PROMPT_SECTION_DEFS.find((s) => s.key === key)!;
}

/** Editor snapshot for one section (safe to pass to client components). */
export type PackSectionSnapshot = {
  key: PromptSectionKey;
  priority: number;
  label: string;
  description: string;
  body: string;
  defaultBody: string;
  customized: boolean;
};
