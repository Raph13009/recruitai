import { failedImport, importCv } from "@/lib/ats/import";
import { MAX_CV_BYTES } from "@/lib/ats/cv";
import { recruiterOr401 } from "@/lib/api";
import { rateLimit } from "@/lib/rate-limit";

/** The matches are computed after the response, in the same function. */
export const maxDuration = 300;

/** Room for the other fields and the separators of the form. */
const MAX_BODY_BYTES = MAX_CV_BYTES + 64 * 1024;

const refused = (message: string, status: number) => Response.json(failedImport(message), { status });

/**
 * Imports one CV, for the candidate `candidateId` when it is given. Every answer is an ImportResult: a file that
 * cannot be imported is « failed » with its reason.
 */
export async function POST(req: Request) {
  const auth = await recruiterOr401();
  if ("error" in auth) return auth.error;
  const agencyId = auth.recruiter.agency.id;
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) {
    return refused("Ce fichier dépasse 4 Mo. Allégez le PDF, puis réessayez.", 413);
  }
  if (!rateLimit(`cv:${agencyId}`, 200, 10 * 60_000)) {
    return refused("Trop de CV importés d’un coup. Réessayez dans quelques minutes.", 429);
  }
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return refused("Choisissez un CV au format PDF.", 400);
  const jobId = String(form?.get("jobId") ?? "").trim() || null;
  const candidateId = String(form?.get("candidateId") ?? "").trim() || null;
  const bytes = new Uint8Array(await file.arrayBuffer());
  return Response.json(await importCv(agencyId, { name: file.name, bytes }, jobId, candidateId));
}
