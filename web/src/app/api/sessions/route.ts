import { NextRequest } from "next/server";
import { z } from "zod";
import { fail, readJson, recruiterOr401 } from "@/lib/api";
import { applyTo, attachSession, BEING_ERASED, createLink, findOrCreateCandidate } from "@/lib/ats/candidates";
import { expiryIn } from "@/lib/ats/expiry";
import { createSession, getJob } from "@/lib/db";
import { candidatesAvailable } from "@/lib/db/ats";
import { candidateIdentitySchema } from "@/lib/interview/greeting";

const bodySchema = z.object({
  jobId: z.string().min(1),
  candidateLabel: z.string().max(80).optional(),
  candidateEmail: z.email().max(254).optional(),
  candidate: candidateIdentitySchema.optional(),
});

/** Creates an interview link for one of the signed-in recruiter's open jobs. */
export async function POST(req: NextRequest) {
  const auth = await recruiterOr401();
  if ("error" in auth) return auth.error;

  const body = await readJson(req, bodySchema);
  if ("error" in body) return body.error;
  const agencyId = auth.recruiter.agency.id;

  if (candidatesAvailable()) {
    const email = body.data.candidateEmail?.trim().toLowerCase();
    if (!email) return fail("Indiquez l’e-mail du candidat.", 400);
    const job = await getJob(agencyId, body.data.jobId);
    if (!job || job.status !== "open") return fail("Poste introuvable ou fermé.", 404);
    const identity = body.data.candidate ?? { civility: null, first_name: null, last_name: null };
    const { candidate } = await findOrCreateCandidate(agencyId, { ...identity, email, phone: null });
    if (candidate.erasing_at) return fail(BEING_ERASED, 409);
    const application = await applyTo(candidate, job);
    const session = await createLink({ application, candidate, job, identity, maxAttempts: 1 });
    if (!session) return fail("Impossible de créer l’invitation pour ce poste.", 409);
    return Response.json(
      { id: session.id, token: session.token, link: `${req.nextUrl.origin}/interview/${session.token}` },
      { status: 201 },
    );
  }

  const created = await createSession(agencyId, { ...body.data, expiresAt: expiryIn() });
  if (!created) return fail("Poste introuvable ou fermé.", 404);
  const session = await attachSession(created);
  return Response.json(
    { id: session.id, token: session.token, link: `${req.nextUrl.origin}/interview/${session.token}` },
    { status: 201 },
  );
}
