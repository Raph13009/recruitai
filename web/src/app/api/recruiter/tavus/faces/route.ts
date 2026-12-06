import { fail, handleError, recruiterOr401 } from "@/lib/api";
import { canManageAgency } from "@/lib/auth/permissions";
import { env } from "@/lib/env";
import { listSelectableTavusFaces } from "@/lib/tavus/faces";
import { estimateTavusUsd, TAVUS_ESTIMATE } from "@/lib/tavus/pricing";

/** Owner-only: Faces available on the Tavus account for the experimental lab. */
export async function GET() {
  const auth = await recruiterOr401();
  if ("error" in auth) return auth.error;
  if (!canManageAgency(auth.recruiter.role)) return fail("Accès refusé.", 403);
  if (!env.tavusExperimental() || !env.tavusApiKey()) {
    return Response.json({ configured: false, faces: [], estimates: null });
  }
  try {
    const faces = await listSelectableTavusFaces();
    return Response.json({
      configured: true,
      faces,
      estimates: {
        minutes_5: estimateTavusUsd(5),
        minutes_10: estimateTavusUsd(10),
        notes: TAVUS_ESTIMATE.notes,
      },
    });
  } catch (err) {
    return handleError(err);
  }
}
