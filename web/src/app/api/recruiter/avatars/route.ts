import { fail, handleError, recruiterOr401 } from "@/lib/api";
import { canManageAgency } from "@/lib/auth/permissions";
import { env } from "@/lib/env";
import { listAgencyTavusFaces } from "@/lib/tavus/faces";

/** Faces available for the agency interviewer (curated visio catalog). */
export async function GET() {
  const auth = await recruiterOr401();
  if ("error" in auth) return auth.error;
  if (!canManageAgency(auth.recruiter.role)) return fail("Accès refusé.", 403);
  if (!env.tavusExperimental() || !env.tavusApiKey()) {
    return Response.json({ configured: false, sandbox: false, avatars: [] });
  }
  try {
    const faces = await listAgencyTavusFaces();
    return Response.json({
      configured: true,
      sandbox: false,
      avatars: faces.map((f) => ({
        id: f.id,
        name: f.name,
        preview_url: f.preview_url,
        source: "public" as const,
        note: f.note,
      })),
    });
  } catch (err) {
    return handleError(err);
  }
}
