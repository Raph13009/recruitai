// Shared setup for the candidate tests: an agency of the mock database with candidates.
import { randomUUID } from "node:crypto";
import type { CvProfile } from "@/lib/db/ats/types";

export const PROFILE: CvProfile = {
  experiences: [
    { title: "Comptable", company: "Cabinet Exemple", period: "2020 – 2024", description: "Révision des comptes et déclarations fiscales." },
  ],
  education: [{ title: "DCG", school: "Lycée Exemple", year: "2019" }],
  skills: ["Excel", "CEGID"],
  languages: ["Anglais"],
};

/** What the model answers for a readable CV. */
export const cvAnswer = (patch: object = {}) =>
  JSON.stringify({
    is_cv: true, first_name: "Léa", last_name: "Martin", email: "lea.martin@example.test", phone: "06 12 34 56 78",
    profile: PROFILE, ...patch,
  });

export const matchAnswer = (patch: object = {}) =>
  JSON.stringify({
    level: "strong",
    matches: [
      { criterion: "Révision", evidence: "Révision des comptes" }, { criterion: "Logiciel CEGID", evidence: "CEGID" },
    ],
    to_check: ["L’encadrement est à vérifier."], ...patch,
  });

export async function newAgency(role: "owner" | "member" = "member") {
  const db = await import("@/lib/db");
  const owner = await db.createAgencyWithRecruiter({
    agencyName: "Agence", fullName: "Responsable", email: `ats-${randomUUID()}@example.test`, password: "password-ok",
  });
  const agencyId = owner!.agency_id;
  const job = (await db.listJobs(agencyId))[0];
  const recruiter = {
    id: owner!.id, full_name: "R", email: owner!.email, role, agency: { id: agencyId, name: "Agence", branding: {} },
  };
  return { agencyId, job, recruiter };
}

export type TestAgency = Awaited<ReturnType<typeof newAgency>>;

/** A candidate who applied to the job of the agency, with a CV unless `cv` is null. */
export async function newCandidate(
  { agencyId, job }: TestAgency,
  { email = `c-${randomUUID()}@example.test`, cv = PROFILE, spontaneous = false }:
  { email?: string | null; cv?: CvProfile | null; spontaneous?: boolean } = {},
) {
  const { applyTo, findOrCreateCandidate } = await import("@/lib/ats/candidates");
  const { addCv } = await import("@/lib/db/ats");
  const { candidate } = await findOrCreateCandidate(agencyId, {
    email, phone: null, civility: null, first_name: "Paul", last_name: "Durand",
  });
  const application = await applyTo(candidate, spontaneous ? null : job);
  if (cv) {
    await addCv({
      id: randomUUID(), agency_id: agencyId, candidate_id: candidate.id, filename: "cv.pdf", size_bytes: 10,
      file_key: null, first_name: null, last_name: null, profile: cv, created_at: new Date().toISOString(),
    });
  }
  return { candidate, application };
}

export const formOf = (fields: Record<string, string>) => {
  const form = new FormData();
  for (const [name, value] of Object.entries(fields)) form.set(name, value);
  return form;
};
