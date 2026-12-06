import "server-only";
import { listFaces, type TavusFace } from "@/lib/tavus/client";

/**
 * Preferred stock faces for RecruitAI demos (professional / welcoming).
 * IDs come from the live Tavus account list — never invent UUIDs.
 */
export const PREFERRED_TAVUS_FACES = [
  { id: "r4b03c679d42", name: "Joyce", note: "Pro · accueillante" },
  { id: "r8fbdfb197a8", name: "Audrey", note: "Pro · naturelle" },
  { id: "rc8992fe8e8e", name: "Brooke", note: "Pro · claire" },
  { id: "r8495a788aa1", name: "Lee", note: "Pro · masculin" },
  { id: "r12de861fc9f", name: "Emily", note: "Pro · chaleureuse" },
] as const;

export type TavusFaceOption = {
  id: string;
  name: string;
  preview_url: string | null;
  note?: string;
  preferred: boolean;
};

/** Faces usable on this account, preferred ones first. */
export async function listSelectableTavusFaces(): Promise<TavusFaceOption[]> {
  const faces = await listFaces({ limit: 50 });
  return rankFaces(faces);
}

export function rankFaces(faces: TavusFace[]): TavusFaceOption[] {
  const byId = new Map(faces.map((f) => [f.face_id, f]));
  const preferred: TavusFaceOption[] = [];
  const seen = new Set<string>();

  for (const p of PREFERRED_TAVUS_FACES) {
    const hit = byId.get(p.id);
    if (!hit) continue;
    preferred.push({
      id: hit.face_id,
      name: hit.face_name || p.name,
      preview_url: hit.thumbnail_image_url ?? null,
      note: p.note,
      preferred: true,
    });
    seen.add(hit.face_id);
  }

  const rest = faces
    .filter((f) => !seen.has(f.face_id))
    .map((f) => ({
      id: f.face_id,
      name: f.face_name,
      preview_url: f.thumbnail_image_url ?? null,
      preferred: false,
    }));

  return [...preferred, ...rest];
}

export function defaultTavusFaceId(available: TavusFaceOption[]): string {
  return available.find((f) => f.preferred)?.id ?? available[0]?.id ?? PREFERRED_TAVUS_FACES[0].id;
}
