import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { canManageAgency, withRole } from "@/lib/auth/permissions";
import { readSessionRecruiterId } from "@/lib/auth/session";
import { getAgency, getRecruiter } from "@/lib/db";
import type { CurrentRecruiter } from "@/lib/db/types";
import { env } from "@/lib/env";

// Data Access Layer for accounts: every page, Server Action and Route Handler of the recruiter
// space goes through here, so the session is checked next to the data and never trusted from the UI.

/** The signed-in recruiter, or null. Memoized for the duration of one render. */
export const getCurrentRecruiter = cache(async (): Promise<CurrentRecruiter | null> => {
  const recruiterId = await readSessionRecruiterId();
  if (!recruiterId) return null;
  const recruiter = await getRecruiter(recruiterId);
  const agency = recruiter && (await getAgency(recruiter.agency_id));
  if (!recruiter || !agency) return null;
  return {
    id: recruiter.id,
    full_name: recruiter.full_name,
    email: recruiter.email,
    role: withRole(recruiter.role),
    agency: { id: agency.id, name: agency.name, branding: agency.branding },
  };
});

/** For pages and Server Actions: sends anonymous visitors to the sign-in page. */
export async function requireRecruiter(): Promise<CurrentRecruiter> {
  const recruiter = await getCurrentRecruiter();
  if (!recruiter) redirect("/login");
  return recruiter;
}

/** Owner-only actions (jobs, settings, team invites). Members are sent back to the dashboard. */
export async function requireOwner(): Promise<CurrentRecruiter> {
  const recruiter = await requireRecruiter();
  if (!canManageAgency(recruiter.role)) redirect("/recruiter");
  return recruiter;
}

/** True when the signed-in recruiter is the platform support inbox (CONTACT_TO). */
export function isSupportAdmin(recruiter: CurrentRecruiter): boolean {
  return recruiter.email.trim().toLowerCase() === env.contactTo().trim().toLowerCase();
}

/** Platform support admin only (cross-agency ticket inbox). */
export async function requireSupportAdmin(): Promise<CurrentRecruiter> {
  const recruiter = await requireRecruiter();
  if (!isSupportAdmin(recruiter)) redirect("/recruiter/support");
  return recruiter;
}
