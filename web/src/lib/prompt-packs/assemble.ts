import "server-only";
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { getPromptPack, packOpeningLine, type PromptPackMeta } from "@/lib/prompt-packs/registry";
import {
  PROMPT_SECTION_DEFS,
  type PackSectionSnapshot,
  type PromptOverridesV1,
  type PromptSectionKey,
  sanitizePromptOverrides,
} from "@/lib/prompt-packs/sections";

export type { PackSectionSnapshot };

const HEADER = `# RecruitAI V1 — instructions d'entretien (assemblage)

Tu conduis un entretien vocal. Tes réponses sont lues à voix haute : pas d'emojis, de listes à puces parlées, ni de formatage non oral.
Les sections ci-dessous sont ordonnées par priorité. En cas de tension entre deux règles, la section de priorité numérique la plus basse (1 = la plus haute) l'emporte.
N'invente pas de faits hors « job_context ». N'annonce jamais de score ni de décision d'embauche.
`;

export type AssembledPromptPack = {
  text: string;
  sections: string[];
  packId: string;
  openingLine: string;
};

function interviewConfigDir(): string {
  const candidates = [
    path.join(process.cwd(), "src", "data", "prompt-packs", "sections"),
    path.join(process.cwd(), "..", "bot", "interview_config"),
    path.join(process.cwd(), "bot", "interview_config"),
    path.join(__dirname, "..", "..", "data", "prompt-packs", "sections"),
  ];
  for (const dir of candidates) {
    if (existsSync(path.join(dir, "guardrails.md"))) return dir;
  }
  throw new Error("interview_config introuvable (guardrails.md).");
}

function stripMetaHeadings(md: string): string {
  const lines: string[] = [];
  for (const line of md.split("\n")) {
    const stripped = line.trim();
    if (stripped.startsWith("**Priorité :**")) continue;
    if (stripped.startsWith("**Provenance :**")) continue;
    if (stripped.startsWith("**Variable produit")) continue;
    if (stripped.startsWith("**Source :**")) continue;
    if (stripped.startsWith("**Note :**") && (stripped.includes("Phoenix") || stripped.includes("Tavus"))) continue;
    // Keep end_call guidance (Tavus system hang-up). Drop obsolete Phoenix tags only.
    if (stripped.includes("Phoenix") && !stripped.includes("end_call")) continue;
    lines.push(line);
  }
  return lines.join("\n").trim();
}

function readDefaultSection(key: PromptSectionKey): string {
  const def = PROMPT_SECTION_DEFS.find((s) => s.key === key)!;
  const dir = interviewConfigDir();
  return stripMetaHeadings(readFileSync(path.join(dir, def.file), "utf8"));
}

function openingBlock(openingLine: string): string {
  return (
    "\n\n---\n\n## [0] opening\n\n" +
    `Ouverture exacte, une seule fois, puis attends : « ${openingLine} »\n` +
    "Ne régénère jamais cette intro plus tard.\n"
  );
}

function resolveOpeningTemplate(pack: PromptPackMeta, overrides?: PromptOverridesV1 | null): string {
  const custom = overrides?.opening_template?.trim();
  return custom || pack.openingTemplate;
}

/**
 * Snapshot of every section for the editor (defaults + overrides).
 * Safe: always returns all known keys; never invents unknown sections.
 */
export function loadPackSectionSnapshots(
  packOrId: string | PromptPackMeta,
  overridesRaw?: unknown,
): { pack: PromptPackMeta; openingTemplate: string; defaultOpeningTemplate: string; sections: PackSectionSnapshot[] } | null {
  const pack = typeof packOrId === "string" ? getPromptPack(packOrId) : packOrId;
  if (!pack) return null;
  const overrides = sanitizePromptOverrides(overridesRaw);
  const sections: PackSectionSnapshot[] = PROMPT_SECTION_DEFS.map((def) => {
    const defaultBody = readDefaultSection(def.key);
    const override = overrides?.sections?.[def.key]?.trim();
    return {
      key: def.key,
      priority: def.priority,
      label: def.label,
      description: def.description,
      defaultBody,
      body: override || defaultBody,
      customized: Boolean(override),
    };
  });
  return {
    pack,
    defaultOpeningTemplate: pack.openingTemplate,
    openingTemplate: resolveOpeningTemplate(pack, overrides),
    sections,
  };
}

function assembleFromParts(
  pack: PromptPackMeta,
  persona: string,
  overrides?: PromptOverridesV1 | null,
): AssembledPromptPack {
  const parts: string[] = [HEADER];
  const used: string[] = [];
  for (const def of PROMPT_SECTION_DEFS) {
    const override = overrides?.sections?.[def.key]?.trim();
    const body = override || readDefaultSection(def.key);
    parts.push(`\n\n---\n\n## [${def.priority}] ${def.key}\n\n${body}`);
    used.push(def.key);
  }
  const template = resolveOpeningTemplate(pack, overrides);
  const openingLine = template.replaceAll("{persona}", persona.trim() || "Audrey");
  const text = `${parts.join("").trim()}\n${openingBlock(openingLine)}`;
  return { text, sections: used, packId: pack.id, openingLine };
}

/**
 * Full system instruction for a prompt pack (Fideliance, …).
 * Overrides (if any) replace whole sections; missing keys keep the pack default.
 */
export function assemblePromptPack(
  packOrId: string | PromptPackMeta,
  persona: string = "Audrey",
  overridesRaw?: unknown,
): AssembledPromptPack | null {
  const pack = typeof packOrId === "string" ? getPromptPack(packOrId) : packOrId;
  if (!pack) return null;
  const overrides = sanitizePromptOverrides(overridesRaw);
  return assembleFromParts(pack, persona, overrides);
}

/** @deprecated use assemblePromptPack — kept for packOpeningLine imports */
export { packOpeningLine };
