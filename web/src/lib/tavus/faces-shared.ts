/**
 * Curated Tavus faces (IDs from the live account list). Client-safe.
 * Never invent UUIDs.
 */

/** Lab A/B only. */
export const LAB_TAVUS_FACES = [
  { id: "r8fbdfb197a8", name: "Audrey", note: "Pro · naturelle" },
  { id: "rff4f230c435", name: "Thomas", note: "Pro · masculin" },
] as const;

/** Agency settings / production interviews. */
export const AGENCY_TAVUS_FACES = [
  { id: "r042bf0ddb46", name: "Deborah", note: "Pro · posée" },
  { id: "r8495a788aa1", name: "Lee", note: "Pro · masculin" },
  { id: "r1be256ed5f2", name: "Aaliyah", note: "Pro · chaleureuse" },
  { id: "r8fbdfb197a8", name: "Audrey", note: "Pro · naturelle" },
  { id: "r4b03c679d42", name: "Joyce", note: "Pro · accueillante" },
  { id: "rbb3d627a705", name: "Mateo", note: "Pro · masculin" },
  { id: "ra60269d91d3", name: "Janet", note: "Pro · dynamique" },
  { id: "rff4f230c435", name: "Thomas", note: "Pro · masculin" },
] as const;

export type LabTavusFaceId = (typeof LAB_TAVUS_FACES)[number]["id"];
export type AgencyTavusFaceId = (typeof AGENCY_TAVUS_FACES)[number]["id"];

export function isLabTavusFaceId(faceId: string | null | undefined): boolean {
  const id = (faceId ?? "").trim();
  return LAB_TAVUS_FACES.some((f) => f.id === id);
}

export function isAgencyTavusFaceId(faceId: string | null | undefined): boolean {
  const id = (faceId ?? "").trim();
  return AGENCY_TAVUS_FACES.some((f) => f.id === id);
}

export function defaultLabTavusFaceId(): string {
  return LAB_TAVUS_FACES[0].id;
}

export function defaultAgencyTavusFaceId(): string {
  return AGENCY_TAVUS_FACES.find((f) => f.name === "Audrey")?.id ?? AGENCY_TAVUS_FACES[0].id;
}

export function agencyFaceById(faceId: string | null | undefined) {
  const id = (faceId ?? "").trim();
  return AGENCY_TAVUS_FACES.find((f) => f.id === id) ?? null;
}
