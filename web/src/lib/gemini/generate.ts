import "server-only";
import { GoogleGenAI } from "@google/genai";
import { env, requireEnv } from "@/lib/env";

const RETRYABLE = /503|UNAVAILABLE|429|RESOURCE_EXHAUSTED|high demand|overloaded|quota|temporarily/i;

/** Primary + fallbacks when a model is saturated (503 / high demand). */
export function reportModelCascade(): string[] {
  const primary = env.geminiReportModel() || "gemini-3.1-flash-lite";
  const fallbacks = [
    "gemini-2.5-flash-lite",
    "gemini-2.5-flash",
    "gemini-2.0-flash",
    "gemini-flash-latest",
  ];
  return [primary, ...fallbacks.filter((m) => m !== primary)];
}

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

function errorText(err: unknown): string {
  if (err instanceof Error) return `${err.message}\n${err.stack ?? ""}`;
  try {
    return JSON.stringify(err);
  } catch {
    return String(err);
  }
}

function isRetryable(err: unknown): boolean {
  return RETRYABLE.test(errorText(err));
}

export type GeminiJsonGenerateArgs = {
  instruction: string;
  schema: unknown;
  temperature?: number;
  pdf?: { bytes: Buffer; mimeType: string };
  /** Override cascade (defaults to report models). */
  models?: string[];
  /** Attempts per model before moving to the next (default 3). */
  attemptsPerModel?: number;
};

/**
 * generateContent with JSON schema — retries + model fallbacks so 503/high-demand
 * almost never reaches the user.
 */
export async function generateGeminiJson(args: GeminiJsonGenerateArgs): Promise<string> {
  const apiKey = requireEnv(env.geminiApiKey(), "GEMINI_API_KEY");
  const ai = new GoogleGenAI({ apiKey });
  const models = args.models?.length ? args.models : reportModelCascade();
  const attemptsPerModel = args.attemptsPerModel ?? 3;

  type Part =
    | { text: string }
    | { inlineData: { mimeType: string; data: string } };

  const parts: Part[] = [{ text: args.instruction }];
  if (args.pdf) {
    parts.push({
      inlineData: {
        mimeType: args.pdf.mimeType || "application/pdf",
        data: args.pdf.bytes.toString("base64"),
      },
    });
  }

  let lastError: unknown;

  for (let mi = 0; mi < models.length; mi++) {
    const model = models[mi]!;
    for (let attempt = 1; attempt <= attemptsPerModel; attempt++) {
      try {
        const response = await ai.models.generateContent({
          model,
          contents: [{ role: "user", parts }],
          config: {
            temperature: args.temperature ?? 0.2,
            responseMimeType: "application/json",
            responseJsonSchema: args.schema,
          },
        });
        const text = response.text?.trim();
        if (!text) throw new Error("Réponse Gemini vide.");
        return text;
      } catch (err) {
        lastError = err;
        const retryable = isRetryable(err);
        console.warn(
          `[gemini] model=${model} attempt=${attempt}/${attemptsPerModel} retryable=${retryable}`,
          errorText(err).slice(0, 400),
        );
        if (!retryable) break;
        // Backoff before same-model retry; longer jump before next model.
        const delay =
          attempt < attemptsPerModel
            ? 400 * 2 ** (attempt - 1) + Math.floor(Math.random() * 200)
            : 800 + Math.floor(Math.random() * 400);
        await sleep(delay);
      }
    }
  }

  console.error("[gemini] all models exhausted", lastError);
  throw new Error(
    "Le service IA est momentanément saturé. Réessayez dans quelques secondes.",
    { cause: lastError },
  );
}

/** Plain-text / freeform generateContent with the same retry + fallback cascade. */
export async function generateGeminiText(args: {
  instruction: string;
  temperature?: number;
  models?: string[];
  attemptsPerModel?: number;
  schema?: unknown;
  responseMimeType?: string;
}): Promise<string> {
  const apiKey = requireEnv(env.geminiApiKey(), "GEMINI_API_KEY");
  const ai = new GoogleGenAI({ apiKey });
  const models = args.models?.length ? args.models : reportModelCascade();
  const attemptsPerModel = args.attemptsPerModel ?? 3;

  let lastError: unknown;

  for (const model of models) {
    for (let attempt = 1; attempt <= attemptsPerModel; attempt++) {
      try {
        const response = await ai.models.generateContent({
          model,
          contents: args.instruction,
          config: {
            temperature: args.temperature ?? 0.4,
            ...(args.responseMimeType
              ? { responseMimeType: args.responseMimeType }
              : {}),
            ...(args.schema ? { responseJsonSchema: args.schema } : {}),
          },
        });
        const text = response.text?.trim();
        if (!text) throw new Error("Réponse Gemini vide.");
        return text;
      } catch (err) {
        lastError = err;
        if (!isRetryable(err)) break;
        console.warn(
          `[gemini-text] model=${model} attempt=${attempt}/${attemptsPerModel}`,
          errorText(err).slice(0, 300),
        );
        await sleep(400 * 2 ** (attempt - 1) + Math.floor(Math.random() * 200));
      }
    }
  }

  console.error("[gemini-text] all models exhausted", lastError);
  throw new Error(
    "Le service IA est momentanément saturé. Réessayez dans quelques secondes.",
  );
}
