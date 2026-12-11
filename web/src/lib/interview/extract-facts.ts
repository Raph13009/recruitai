import "server-only";
import { GoogleGenAI } from "@google/genai";
import { z } from "zod";
import { mergeExtractedFacts, memoryNeedsTranscriptEnrichment } from "@/lib/interview/facts-merge";
import type { CandidateMemory, FactInput } from "@/lib/interview/memory";
import { env } from "@/lib/env";

export { mergeExtractedFacts, memoryNeedsTranscriptEnrichment };

/** Small, cheap model for post-call factual extraction (not Live). */
const DEFAULT_REPORT_MODEL = "gemini-3.1-flash-lite";

const extractedItemSchema = z.object({
  raw: z.string().trim().min(1).max(500),
  normalized: z.string().trim().max(120).nullable().optional(),
});

const extractedSchema = z.object({
  name: extractedItemSchema.nullable().optional(),
  experience_sector: z.array(extractedItemSchema).max(8).optional(),
  experience_tasks: z.array(extractedItemSchema).max(12).optional(),
  availability: extractedItemSchema.nullable().optional(),
  shift_preference: extractedItemSchema.nullable().optional(),
  salary_expectation: extractedItemSchema.nullable().optional(),
  candidate_questions: z.array(extractedItemSchema).max(8).optional(),
});

export type TranscriptLine = { role: "agent" | "candidate" | string; text: string };

const RESPONSE_SCHEMA = {
  type: "object",
  properties: {
    name: {
      type: "object",
      nullable: true,
      properties: {
        raw: { type: "string" },
        normalized: { type: "string", nullable: true },
      },
      required: ["raw"],
    },
    experience_sector: {
      type: "array",
      items: {
        type: "object",
        properties: {
          raw: { type: "string" },
          normalized: { type: "string", nullable: true },
        },
        required: ["raw"],
      },
    },
    experience_tasks: {
      type: "array",
      items: {
        type: "object",
        properties: {
          raw: { type: "string" },
          normalized: { type: "string", nullable: true },
        },
        required: ["raw"],
      },
    },
    availability: {
      type: "object",
      nullable: true,
      properties: {
        raw: { type: "string" },
        normalized: { type: "string", nullable: true },
      },
      required: ["raw"],
    },
    shift_preference: {
      type: "object",
      nullable: true,
      properties: {
        raw: { type: "string" },
        normalized: { type: "string", nullable: true },
      },
      required: ["raw"],
    },
    salary_expectation: {
      type: "object",
      nullable: true,
      properties: {
        raw: { type: "string" },
        normalized: { type: "string", nullable: true },
      },
      required: ["raw"],
    },
    candidate_questions: {
      type: "array",
      items: {
        type: "object",
        properties: {
          raw: { type: "string" },
          normalized: { type: "string", nullable: true },
        },
        required: ["raw"],
      },
    },
  },
  required: [
    "name",
    "experience_sector",
    "experience_tasks",
    "availability",
    "shift_preference",
    "salary_expectation",
    "candidate_questions",
  ],
} as const;

function formatTranscript(turns: TranscriptLine[]): string {
  return turns
    .map((t) => {
      const who = t.role === "candidate" ? "Candidat" : "Intervieweur";
      return `${who}: ${t.text.trim()}`;
    })
    .filter((line) => line.length > 12)
    .join("\n")
    .slice(0, 24_000);
}

function toInputs(parsed: z.infer<typeof extractedSchema>): FactInput[] {
  const out: FactInput[] = [];
  const push = (
    field: FactInput["field"],
    item: { raw: string; normalized?: string | null } | null | undefined,
  ) => {
    if (!item?.raw?.trim()) return;
    out.push({
      field,
      raw: item.raw.trim().slice(0, 500),
      normalized: item.normalized?.trim() || null,
    });
  };
  push("name", parsed.name);
  for (const item of parsed.experience_sector ?? []) push("experience_sector", item);
  for (const item of parsed.experience_tasks ?? []) push("experience_tasks", item);
  push("availability", parsed.availability);
  push("shift_preference", parsed.shift_preference);
  push("salary_expectation", parsed.salary_expectation);
  for (const item of parsed.candidate_questions ?? []) push("candidate_question", item);
  return out;
}

/**
 * Extract factual slots from the transcript with a small Gemini model.
 * Returns only what the candidate explicitly said — never invents.
 */
export async function extractFactsFromTranscript(
  turns: TranscriptLine[],
  workingHours: string[],
): Promise<FactInput[]> {
  const apiKey = env.geminiApiKey();
  if (!apiKey) return [];

  const candidateSaid = turns.some((t) => t.role === "candidate" && t.text.trim().length > 1);
  if (!candidateSaid) return [];

  const transcript = formatTranscript(turns);
  if (!transcript.trim()) return [];

  const modelId = env.geminiReportModel() ?? DEFAULT_REPORT_MODEL;

  const hoursHint = workingHours.length
    ? `Créneaux de la fiche (pour shift_preference.normalized uniquement si le candidat en choisit un) : ${workingHours.join(" | ")}. Sinon « les deux » ou « aucun ».`
    : "";

  const prompt = `Tu extrais UNIQUEMENT des faits explicitement déclarés par le Candidat dans cette transcription d'entretien RH en français.

Règles strictes :
- Ne rien inventer. Si un champ n'est pas dit clairement → null ou [].
- raw = mots du candidat (ou paraphrase très fidèle et courte).
- normalized :
  - name : prénom seul si possible
  - availability : "immediate" ou date ISO YYYY-MM-DD si clairement datée, sinon null
  - shift_preference : un des créneaux listés, ou "les deux", ou "aucun"
  - salary_expectation : nombre décimal en euros brut/heure si dit, sinon null
  - experience_sector / experience_tasks : libellés courts ; "aucune" si le candidat dit n'avoir aucune expérience
- candidate_questions : questions posées par le candidat (pas celles de l'intervieweur)
- Ignore les salutations et le blabla sans fait RH.

${hoursHint}

Transcription :
${transcript}`;

  try {
    const ai = new GoogleGenAI({ apiKey });
    const response = await ai.models.generateContent({
      model: modelId,
      contents: prompt,
      config: {
        temperature: 0,
        responseMimeType: "application/json",
        responseJsonSchema: RESPONSE_SCHEMA,
      },
    });
    const text = response.text?.trim();
    if (!text) return [];
    const json = JSON.parse(text) as unknown;
    const parsed = extractedSchema.safeParse(json);
    if (!parsed.success) return [];
    return toInputs(parsed.data);
  } catch (err) {
    console.error("[extract-facts] Gemini extraction failed", err);
    return [];
  }
}

/** Enrich sparse live-tool memory from the transcript. */
export async function enrichMemoryFromTranscript(
  memory: CandidateMemory,
  turns: TranscriptLine[],
  workingHours: string[],
): Promise<{ memory: CandidateMemory; fromTranscript: boolean }> {
  if (!memoryNeedsTranscriptEnrichment(memory)) {
    return { memory, fromTranscript: false };
  }
  const inputs = await extractFactsFromTranscript(turns, workingHours);
  if (!inputs.length) return { memory, fromTranscript: false };
  return { memory: mergeExtractedFacts(memory, inputs, workingHours), fromTranscript: true };
}
