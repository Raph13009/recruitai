import "server-only";
import { randomUUID } from "node:crypto";
import { GoogleGenAI } from "@google/genai";
import { z } from "zod";
import { env, requireEnv } from "@/lib/env";
import { formatEur } from "@/lib/format";
import { jobFactsSchema, type JobFacts } from "@/lib/job";
import { loadPackSectionSnapshots } from "@/lib/prompt-packs/assemble";
import { getPromptPack } from "@/lib/prompt-packs/registry";
import {
  PROMPT_SECTION_KEYS,
  sanitizePromptOverrides,
  type PromptOverridesV1,
  type PromptSectionKey,
} from "@/lib/prompt-packs/sections";

/** Catalog pack whose markdown files are the templates for every generated job. */
export const BRIEF_TEMPLATE_PACK_ID = "fideliance_collaborateur_comptable";

const MAX_TEXT = 40_000;
const MAX_PDF_BYTES = 8 * 1024 * 1024;

const generatedFactsSchema = z.object({
  job_title: z.string().trim().min(2).max(120),
  location: z.string().trim().min(1).max(120),
  contract: z.string().trim().min(1).max(200),
  salary_gross_hourly_eur: z.number().positive().max(1000).nullable().optional(),
  salary_note: z.string().trim().max(400).optional(),
  working_hours: z.array(z.string().trim().min(1)).min(1).max(4),
  tasks: z.string().trim().min(2).max(800),
  experience: z.string().trim().min(2).max(400),
  start_date_rule: z.string().trim().optional(),
  disclaimer: z.string().trim().max(400).optional(),
  job_title_spoken: z.string().trim().max(120).optional(),
  first_question: z.string().trim().max(300).optional(),
});

const sectionMapSchema = z.object({
  guardrails: z.string().min(20),
  identity: z.string().min(20),
  personality: z.string().min(20),
  interview_flow: z.string().min(20),
  objectives: z.string().min(20),
  job_context: z.string().min(20),
  scenarios: z.string().min(20),
  closing: z.string().min(20),
});

const generatedSchema = z.object({
  facts: generatedFactsSchema,
  opening_template: z.string().trim().min(20).max(800),
  sections: sectionMapSchema,
});

export type GenerateJobFromBriefInput = {
  agencyName: string;
  text?: string;
  pdf?: { bytes: Buffer; mimeType: string; fileName?: string };
};

export type GenerateJobFromBriefResult = {
  facts: JobFacts;
  promptOverrides: PromptOverridesV1;
};

const RESPONSE_SCHEMA = {
  type: "object",
  properties: {
    facts: {
      type: "object",
      properties: {
        job_title: { type: "string" },
        location: { type: "string" },
        contract: { type: "string" },
        salary_gross_hourly_eur: { type: "number", nullable: true },
        salary_note: { type: "string" },
        working_hours: { type: "array", items: { type: "string" } },
        tasks: { type: "string" },
        experience: { type: "string" },
        start_date_rule: { type: "string" },
        disclaimer: { type: "string" },
        job_title_spoken: { type: "string" },
        first_question: { type: "string" },
      },
      required: ["job_title", "location", "contract", "working_hours", "tasks", "experience"],
    },
    opening_template: { type: "string" },
    sections: {
      type: "object",
      properties: Object.fromEntries(
        PROMPT_SECTION_KEYS.map((k) => [k, { type: "string" }]),
      ) as Record<string, { type: string }>,
      required: [...PROMPT_SECTION_KEYS],
    },
  },
  required: ["facts", "opening_template", "sections"],
} as const;

function loadTemplates() {
  const pack = getPromptPack(BRIEF_TEMPLATE_PACK_ID);
  if (!pack) throw new Error("Pack template Fideliance introuvable.");
  const snap = loadPackSectionSnapshots(pack);
  if (!snap) throw new Error("Sections template introuvables.");
  const parts: string[] = [
    `### opening_template (modèle)\n${snap.defaultOpeningTemplate}`,
  ];
  for (const s of snap.sections) {
    parts.push(`### ${s.key} — ${s.label}\n${s.defaultBody}`);
  }
  return { pack, templatesBlock: parts.join("\n\n---\n\n") };
}

/**
 * Turn a human job brief (text and/or PDF) into JobFacts + full prompt_overrides
 * for every pack section, guided by the Fideliance templates.
 */
export async function generateJobFromBrief(
  input: GenerateJobFromBriefInput,
): Promise<GenerateJobFromBriefResult> {
  const apiKey = requireEnv(env.geminiApiKey(), "GEMINI_API_KEY");
  const text = (input.text ?? "").trim().slice(0, MAX_TEXT);
  const pdf = input.pdf;

  if (!text && !pdf) {
    throw new Error("Collez un brief ou importez un PDF.");
  }
  if (pdf && pdf.bytes.byteLength > MAX_PDF_BYTES) {
    throw new Error("PDF trop volumineux (8 Mo max).");
  }

  const { pack, templatesBlock } = loadTemplates();
  const agency = input.agencyName.trim() || pack.agencyLabel;

  const instruction = `Tu es un expert RH qui construit un système de prompts d'entretien IA pour RecruitAI / Siveva.

On te donne :
1) Un brief humain (annonce / fiche de poste — souvent incomplet, informel).
2) Les TEMPLATES Fideliance (ouverture + 8 sections). Tu dois les SUIVRE comme structure et niveau d'exigence.

Mission :
- Produire un JSON avec « facts » (fiche poste) + « opening_template » + « sections » (les 8 clés).
- Pour CHAQUE section template, réécris une version adaptée au nouveau poste / entreprise du brief.
- Les garde-fous, personnalité, déroulement, clôture (end_call), identité IA transparente, etc. doivent rester COMPLETS même si le brief ne les mentionne pas — copie la rigueur du template, adapte les noms (entreprise, intitulé, lieu).
- Faits métier (salaire, horaires, missions…) : UNIQUEMENT ce qui est dans le brief. Sinon écris clairement « inconnu » / « non renseigné » dans job_context et facts — NE PAS inventer de chiffres.
- opening_template DOIT contenir « {persona} » (prénom de l'IA injecté à l'exécution).
- Agency / entreprise : utilise « ${agency} » sauf si le brief nomme clairement une autre entreprise (alors utilise celle du brief dans identity/job_context, mais facts.agency restera géré côté serveur).
- working_hours : 1 à 4 créneaux courts. Si absents du brief → ["selon organisation du site"].
- salary_gross_hourly_eur : nombre si clairement indiquable en brut/h, sinon null.
- start_date_rule : "next_monday" sauf date ISO YYYY-MM-DD claire dans le brief.
- Réponds uniquement en JSON conforme au schéma.

TEMPLATES À SUIVRE :
${templatesBlock}

BRIEF CLIENT :
${text || "(voir PDF joint)"}`;

  const modelId = env.geminiReportModel() || "gemini-3.1-flash-lite";
  const ai = new GoogleGenAI({ apiKey });

  type Part =
    | { text: string }
    | { inlineData: { mimeType: string; data: string } };

  const parts: Part[] = [{ text: instruction }];
  if (pdf) {
    parts.push({
      inlineData: {
        mimeType: pdf.mimeType || "application/pdf",
        data: pdf.bytes.toString("base64"),
      },
    });
  }

  const response = await ai.models.generateContent({
    model: modelId,
    contents: [{ role: "user", parts }],
    config: {
      temperature: 0.2,
      responseMimeType: "application/json",
      responseJsonSchema: RESPONSE_SCHEMA,
    },
  });

  const raw = response.text?.trim();
  if (!raw) throw new Error("Gemini n’a renvoyé aucun contenu.");

  let json: unknown;
  try {
    json = JSON.parse(raw) as unknown;
  } catch {
    throw new Error("Réponse Gemini illisible (JSON invalide).");
  }

  const parsed = generatedSchema.safeParse(json);
  if (!parsed.success) {
    throw new Error("Réponse Gemini incomplète — relancez avec un brief plus détaillé.");
  }

  const g = parsed.data;
  const salary =
    g.facts.salary_gross_hourly_eur && g.facts.salary_gross_hourly_eur > 0
      ? g.facts.salary_gross_hourly_eur
      : 1;
  const salaryNote =
    g.facts.salary_note?.trim() ||
    (salary > 1
      ? `${formatEur(salary)} brut de l'heure, hors éventuelles indemnités légales applicables`
      : "Non renseigné dans le brief — ne pas inventer.");

  let opening = g.opening_template.trim();
  if (!opening.includes("{persona}")) {
    opening = opening.replace(
      /^(bonjour[, ]*)/i,
      "Bonjour, je suis {persona}, ",
    );
    if (!opening.includes("{persona}")) {
      opening = `Bonjour, je suis {persona}. ${opening}`;
    }
  }

  const briefId = `brief_${randomUUID().replace(/-/g, "").slice(0, 12)}`;
  const sections: NonNullable<PromptOverridesV1["sections"]> = {};
  for (const key of PROMPT_SECTION_KEYS) {
    const body = g.sections[key as PromptSectionKey]?.trim();
    if (body) sections[key] = body;
  }

  const overrides = sanitizePromptOverrides({
    v: 1,
    opening_template: opening,
    sections,
  });
  if (!overrides?.sections || Object.keys(overrides.sections).length < 8) {
    throw new Error("Toutes les sections du système de prompts n’ont pas été générées.");
  }

  const facts = jobFactsSchema.parse({
    agency,
    job_title: g.facts.job_title,
    location: g.facts.location,
    contract: g.facts.contract,
    salary_gross_hourly_eur: salary,
    salary_note: salaryNote,
    working_hours: g.facts.working_hours,
    tasks: g.facts.tasks,
    experience: g.facts.experience,
    start_date_rule: g.facts.start_date_rule?.trim() || "next_monday",
    disclaimer:
      g.facts.disclaimer?.trim() ||
      `Poste généré depuis un brief client. Ne pas inventer ce qui est marqué inconnu.`,
    job_title_spoken: g.facts.job_title_spoken?.trim() || undefined,
    first_question: g.facts.first_question?.trim() || undefined,
    interview_mode: "interim",
    prompt_pack_id: BRIEF_TEMPLATE_PACK_ID,
    scenario_id: briefId,
    job_origin: "brief_import",
    prompt_overrides: overrides,
  });

  return { facts, promptOverrides: overrides };
}
