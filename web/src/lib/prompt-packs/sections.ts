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

/** The base rules. They come from us: neither a model nor an agency can rewrite them. */
export const LOCKED_SECTION_KEYS: readonly PromptSectionKey[] = [
  "guardrails", "identity", "personality", "interview_flow", "closing",
];
export const isLockedSection = (key: PromptSectionKey) => LOCKED_SECTION_KEYS.includes(key);

/** Browsers send two characters for a line break. The other ones also start a line for a model. */
const LINE_BREAK = /\r\n?|[\u000b\f\u0085\u2028\u2029]/g;

const sectionBodySchema = z
  .string()
  .max(80_000, "Section trop longue (80 000 caractères max).")
  .transform((s) => s.replace(/\u0000/g, "").replace(LINE_BREAK, "\n").trim());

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

/**
 * What may be saved: the opening and the job sections of `next`. The locked sections stay as they are stored,
 * because jobs saved before the lock can have their own.
 */
export function withLockedSections(next: unknown, stored: unknown): PromptOverridesV1 | undefined {
  const wanted = sanitizePromptOverrides(next);
  const kept = sanitizePromptOverrides(stored);
  const sections: PromptOverridesV1["sections"] = {};
  for (const key of PROMPT_SECTION_KEYS) sections[key] = (isLockedSection(key) ? kept : wanted)?.sections?.[key];
  return sanitizePromptOverrides({ v: 1, opening_template: wanted?.opening_template, sections });
}

const MAX_OPENING = 600;
const AI = "(?:intelligence artificielle|IA)(?![\\p{L}\\p{N}])";
/** « {persona}, votre assistante de recrutement IA » or « une intelligence artificielle nommée {persona} ». */
const SAYS_AI = new RegExp(
  `\\{persona\\}[,.]? (?:(?:et )?je suis )?(?:l['’]|(?:une?|votre|notre) )(?:(?:assistant|agent|recruteu|intervieweu)\\p{L}* (?:(?:de|d['’]|en|du) ?\\p{L}+ )?)?${AI}` +
    `|${AI}[ ,]+(?:nommée?|appelée?|qui s['’]appelle|du nom de) \\{persona\\}`, "iu",
);
/** « non une IA », « je ne suis pas vraiment une IA ». */
const DENIES_AI = new RegExp(`(?<!\\p{L})(?:non|pas|ni|jamais|sans|aucune?)(?: [^\\s,.;:!?]+){0,3}? (?:[ld]['’])?${AI}`, "iu");
/** « une vraie personne », « recruteuse humaine », and not « à taille humaine » or « non un humain ». */
const HUMAN = new RegExp(
  "(?<!(?<!\\p{L})(?:non|pas|ni) (?:une? )?(?:\\p{L}+ )?)" +
    "(?:(?:(?<!\\p{L})(?:être|personne|une?|suis|bien)|\\p{L}(?:eur|euse|ère|ier|ante?|iste|trice)|,) humaine?s?(?!\\p{L})" +
    "|(?<!\\p{L})vraie? (?:personne|recruteu|conseill)|personne réelle|en chair et en os)", "iu",
);

const hidesAi = (opening: string) => DENIES_AI.test(opening) || HUMAN.test(opening);
const oneLine = (text: string) => text.replace(LINE_BREAK, " ").replace(/\s+/g, " ").trim();

/** The interviewer must give its name and say that it is an AI. An opening is a sentence to say, not a set of rules. */
export function openingError(raw: string): string | null {
  const opening = oneLine(raw);
  if (opening.length > MAX_OPENING) return `L’ouverture est trop longue : ${MAX_OPENING} caractères au plus.`;
  if (/[«»]|(?:^|\s)#{1,6}\s|\[\d+\]|-{3,}/.test(opening)) return "L’ouverture ne doit contenir ni titre ni guillemets « ».";
  if (!opening.includes("{persona}")) return "L’ouverture doit contenir {persona}, le prénom de l’intervieweur.";
  if (hidesAi(opening)) return "L’ouverture ne peut pas nier que l’intervieweur est une intelligence artificielle, ni le présenter comme un humain.";
  if (!SAYS_AI.test(opening)) return "L’ouverture doit dire que l’intervieweur est une intelligence artificielle, par exemple « Je suis {persona}, une intelligence artificielle ».";
  return null;
}

/** An opening saved before the checks: on one line, without what could end the sentence to say. null when it hides the AI. */
export function storedOpening(raw: string | undefined): string | null {
  if (!raw) return null;
  const opening = oneLine(raw).replace(/[«»]|(?:^|\s)#{1,6}(?=\s)|\[\d+\]|-{3,}/g, " ").replace(/\s+/g, " ").trim().slice(0, MAX_OPENING);
  return hidesAi(opening) ? null : opening || null;
}

/** The one check for what an agency sends, from the form or the API. What was stored before the checks can stay. */
export function checkedOverrides(next: unknown, stored: unknown): { overrides: PromptOverridesV1 | undefined } | { error: string } {
  const overrides = withLockedSections(next, stored);
  const opening = overrides?.opening_template;
  const before = sanitizePromptOverrides(stored)?.opening_template;
  // The editor shows a stored opening as it is spoken.
  if (!opening || opening === before || opening === storedOpening(before)) return { overrides };
  const error = openingError(opening);
  return error ? { error } : { overrides: { ...overrides, opening_template: oneLine(opening) } };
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
  /** Read-only: a base rule. */
  locked: boolean;
};
