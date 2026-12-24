import { after } from "next/server";
import { z } from "zod";
import { fail, readJson } from "@/lib/api";
import { interviewEnded } from "@/lib/ats/candidates";
import { CLOSED_LINK, isClosedLink } from "@/lib/ats/links";
import { completeSession, getSessionByToken } from "@/lib/db";
import { analyzeWhenReady } from "@/lib/interview/analysis-service";
import { candidateReport } from "@/lib/interview/export";

export const maxDuration = 300;

const bodySchema = z.object({
  /** "completed" = the interviewer closed the interview. "left" = the candidate hung up first. */
  reason: z.enum(["completed", "left"]).optional(),
  /** What actually ran in the browser (the video may have fallen back to audio). */
  mode: z.enum(["audio", "avatar"]).optional(),
});

export async function POST(req: Request, ctx: RouteContext<"/api/sessions/[token]/complete">) {
  const { token } = await ctx.params;
  const session = await getSessionByToken(token);
  if (!session) return fail("Lien d'entretien invalide.", 404);
  if (isClosedLink(session)) return fail(CLOSED_LINK, 410);

  const body = await readJson(req, bodySchema);
  if ("error" in body) return body.error;

  const report = await completeSession(token, body.data.reason ?? "left", body.data.mode);
  if (!report) return fail("Poste introuvable.", 404);
  await interviewEnded(session);
  // A repeated call must not pay for the same analysis again.
  if (!report.analysis) {
    after(() =>
      analyzeWhenReady(session.agency_id, session.id, report.attempt_number)
        .catch((err) => console.error("[analysis] failed after the interview", { sessionId: session.id, err })));
  }
  // The report comes back with the answer, as in Raphaël's version (candidate's copy).
  return Response.json({ ok: true, status: "completed", reportId: report.id, report: candidateReport(report.content) });
}
