import { recruiterOr401 } from "@/lib/api";
import { canManageAgency } from "@/lib/auth/permissions";
import { fail } from "@/lib/api";

/** Lab transcripts are discarded — acknowledge only. */
export async function POST() {
  const auth = await recruiterOr401();
  if ("error" in auth) return auth.error;
  if (!canManageAgency(auth.recruiter.role)) return fail("Accès refusé.", 403);
  return Response.json({ ok: true });
}
