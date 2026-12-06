import { NextResponse } from "next/server";
import type { ZodType } from "zod";
import { getCurrentRecruiter } from "@/lib/auth/dal";
import type { CurrentRecruiter } from "@/lib/db/types";
import { ConfigError } from "@/lib/env";

export const fail = (message: string, status = 400) => NextResponse.json({ error: message }, { status });

/** Parses an optional JSON body. An empty body is read as `{}`. */
export async function readJson<T>(req: Request, schema: ZodType<T>): Promise<{ data: T } | { error: NextResponse }> {
  const text = await req.text();
  let raw: unknown = {};
  if (text.trim()) {
    try {
      raw = JSON.parse(text);
    } catch {
      return { error: fail("JSON invalide.") };
    }
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) return { error: fail("Requête invalide.") };
  return { data: parsed.data };
}

/** Gemini / Google API quota or rate-limit signals. */
export function isQuotaError(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err);
  const status = typeof err === "object" && err && "status" in err ? Number((err as { status?: number }).status) : NaN;
  return status === 429 || /429|RESOURCE_EXHAUSTED|exceeded your current quota|rate.?limit|quota/i.test(message);
}

/** Maps thrown errors to a JSON response without leaking internals. */
export function handleError(err: unknown) {
  if (err instanceof ConfigError) return fail(err.message, 503);
  if (isQuotaError(err)) {
    return fail(
      "Quotas gratuits Gemini atteints. Attendez quelques instants, ou activez la facturation sur Google AI Studio pour lever la limite.",
      429,
    );
  }
  const message = err instanceof Error ? err.message : "Erreur serveur.";
  return fail(message.slice(0, 200), 502);
}

/** For recruiter Route Handlers: the signed-in recruiter, or a 401 response. */
export async function recruiterOr401(): Promise<{ recruiter: CurrentRecruiter } | { error: NextResponse }> {
  const recruiter = await getCurrentRecruiter();
  return recruiter ? { recruiter } : { error: fail("Connexion requise.", 401) };
}
