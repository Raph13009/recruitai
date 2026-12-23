import { z } from "zod";
import { fail, handleError, readJson, recruiterOr401 } from "@/lib/api";
import { analyzeAttempt } from "@/lib/interview/analysis-service";

export const maxDuration = 300;

const bodySchema = z.object({ attempt: z.number().int().min(1).max(5) });

/** Runs the text analysis of one attempt, again if needed. */
export async function POST(req: Request, ctx: RouteContext<"/api/recruiter/sessions/[id]/analysis">) {
  const auth = await recruiterOr401();
  if ("error" in auth) return auth.error;
  const body = await readJson(req, bodySchema);
  if ("error" in body) return body.error;
  const { id } = await ctx.params;
  try {
    const analysis = await analyzeAttempt(auth.recruiter.agency.id, id, body.data.attempt);
    return analysis ? Response.json({ ok: true }) : fail("Entretien introuvable.", 404);
  } catch (err) {
    return handleError(err);
  }
}
