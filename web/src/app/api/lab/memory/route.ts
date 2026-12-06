import { z } from "zod";
import { fail, readJson, recruiterOr401 } from "@/lib/api";
import { canManageAgency } from "@/lib/auth/permissions";
import { applyFact, factInputSchema } from "@/lib/interview/memory";
import { progressOf } from "@/lib/interview/progress";
import { answerJobQuestion, JOB_TOPICS } from "@/lib/interview/tools";
import { labJobBrief } from "@/lib/lab/config";
import { labMemoryGet, labMemorySet, labProgressSet } from "@/lib/lab/memory-store";

const bodySchema = z.discriminatedUnion("name", [
  z.object({ name: z.literal("record_candidate_fact"), args: factInputSchema }),
  z.object({ name: z.literal("answer_job_question"), args: z.object({ topic: z.enum(JOB_TOPICS) }) }),
  z.object({ name: z.literal("end_interview"), args: z.object({}).optional() }),
]);

/** In-memory only — never writes to the database. */
export async function POST(req: Request) {
  const auth = await recruiterOr401();
  if ("error" in auth) return auth.error;
  if (!canManageAgency(auth.recruiter.role)) return fail("Accès refusé.", 403);

  const body = await readJson(req, bodySchema);
  if ("error" in body) return body.error;
  const call = body.data;

  switch (call.name) {
    case "record_candidate_fact": {
      const next = applyFact(labMemoryGet(), call.args, labJobBrief().working_hours);
      labMemorySet(next);
      const progress = progressOf(next);
      labProgressSet(progress);
      return Response.json({ ok: true, result: "Information enregistrée (Lab, volatile).", progress });
    }
    case "answer_job_question":
      return Response.json({ ok: true, result: answerJobQuestion(call.args.topic, labJobBrief()) });
    case "end_interview":
      return Response.json({ ok: true, result: "Entretien Lab terminé." });
  }
}
