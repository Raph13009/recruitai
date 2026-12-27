import { createJobFromBriefFor } from "@/lib/interview/create-job-from-brief-form";
import { fail, recruiterOr401 } from "@/lib/api";
import { canManageJobs } from "@/lib/auth/permissions";
import { MAX_PDF_BYTES } from "@/lib/job-limits";

/** The model reads the document, and can be retried. */
export const maxDuration = 300;

/** Room for the other fields and the separators of the form. */
const MAX_BODY_BYTES = MAX_PDF_BYTES + 64 * 1024;

/**
 * Creates a job from the new-job form. The page posts the PDF here, the same way a CV is imported.
 */
export async function POST(req: Request) {
  const auth = await recruiterOr401();
  if ("error" in auth) return auth.error;
  if (!canManageJobs(auth.recruiter.role)) return fail("Seul un responsable peut créer un poste.", 403);
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) {
    return fail("Ce PDF est trop volumineux : 4 Mo au plus.", 413);
  }
  const form = await req.formData().catch(() => null);
  if (!form) return fail("Le document n’a pas pu être lu. Réessayez.", 400);
  const result = await createJobFromBriefFor(auth.recruiter, form);
  if (result.redirectTo) return Response.json({ redirect: result.redirectTo });
  console.error("[jobs/brief]", result.error ?? "création impossible");
  return fail(result.error ?? "La création du poste a échoué. Réessayez dans un instant.");
}
