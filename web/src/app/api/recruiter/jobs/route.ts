import { z } from "zod";
import { fail, readJson, recruiterOr401 } from "@/lib/api";
import { canManageJobs } from "@/lib/auth/permissions";
import { getJob, listJobs, upsertJob } from "@/lib/db";
import { parseKeyPoints } from "@/lib/interview/key-points";
import { jobFactsSchema } from "@/lib/job";
import { checkedOverrides } from "@/lib/prompt-packs/sections";

const bodySchema = z.object({
  id: z.string().optional(),
  status: z.enum(["open", "closed"]).optional(),
  facts: jobFactsSchema,
});

export async function GET() {
  const auth = await recruiterOr401();
  if ("error" in auth) return auth.error;
  return Response.json({ jobs: await listJobs(auth.recruiter.agency.id) });
}

/** Updates a job. New ones come from `/recruiter/jobs/new`, which writes their interview from a brief. */
export async function POST(req: Request) {
  const auth = await recruiterOr401();
  if ("error" in auth) return auth.error;
  if (!canManageJobs(auth.recruiter.role)) return fail("Seul un responsable peut modifier un poste.", 403);
  const body = await readJson(req, bodySchema);
  if ("error" in body) return body.error;
  const { id, status, facts } = body.data;
  if (!id) return fail("Créez le poste depuis la page « Nouveau poste ».", 400);
  if (facts.key_points) {
    const points = parseKeyPoints(facts.key_points);
    if ("error" in points) return fail(points.error, 400);
    facts.key_points = points.keyPoints;
  }
  const agencyId = auth.recruiter.agency.id;
  const existing = await getJob(agencyId, id);
  if (!existing) return fail("Poste introuvable.", 404);
  const checked = checkedOverrides(facts.prompt_overrides, existing.facts.prompt_overrides);
  if ("error" in checked) return fail(checked.error, 400);
  const job = await upsertJob(agencyId, {
    id,
    status,
    facts: {
      ...facts,
      // The agency name on the sheet always comes from the account, and the base rules from us.
      agency: auth.recruiter.agency.name,
      prompt_overrides: checked.overrides,
    },
  });
  return job ? Response.json({ job }) : fail("Poste introuvable.", 404);
}
