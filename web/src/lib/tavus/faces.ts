import "server-only";
import { listFaces, type TavusFace } from "@/lib/tavus/client";
import {
  AGENCY_TAVUS_FACES,
  agencyFaceById,
  defaultAgencyTavusFaceId,
  defaultLabTavusFaceId,
  isAgencyTavusFaceId,
  isLabTavusFaceId,
  LAB_TAVUS_FACES,
} from "@/lib/tavus/faces-shared";

export {
  AGENCY_TAVUS_FACES,
  agencyFaceById,
  defaultAgencyTavusFaceId,
  defaultLabTavusFaceId,
  isAgencyTavusFaceId,
  isLabTavusFaceId,
  LAB_TAVUS_FACES,
};

/** @deprecated Prefer LAB_TAVUS_FACES / AGENCY_TAVUS_FACES. */
export const PREFERRED_TAVUS_FACES = LAB_TAVUS_FACES;

export type TavusFaceOption = {
  id: string;
  name: string;
  preview_url: string | null;
  note?: string;
  preferred: boolean;
};

type FaceCatalog = readonly { id: string; name: string; note: string }[];

function rankCatalog(faces: TavusFace[], catalog: FaceCatalog): TavusFaceOption[] {
  const byId = new Map(faces.map((f) => [f.face_id, f]));
  const out: TavusFaceOption[] = [];
  for (const p of catalog) {
    const hit = byId.get(p.id);
    if (!hit) continue;
    out.push({
      id: hit.face_id,
      name: hit.face_name || p.name,
      preview_url: hit.thumbnail_image_url ?? null,
      note: p.note,
      preferred: true,
    });
  }
  return out;
}

/** Lab: Audrey + Thomas only. */
export async function listSelectableTavusFaces(): Promise<TavusFaceOption[]> {
  const faces = await listFaces({ limit: 50 });
  return rankCatalog(faces, LAB_TAVUS_FACES);
}

/** Agency settings: curated 8 faces. */
export async function listAgencyTavusFaces(): Promise<TavusFaceOption[]> {
  const faces = await listFaces({ limit: 50 });
  return rankCatalog(faces, AGENCY_TAVUS_FACES);
}

/** @deprecated Use listSelectableTavusFaces. */
export function rankFaces(faces: TavusFace[]): TavusFaceOption[] {
  return rankCatalog(faces, LAB_TAVUS_FACES);
}

export function rankLabFaces(faces: TavusFace[]): TavusFaceOption[] {
  return rankCatalog(faces, LAB_TAVUS_FACES);
}

export function defaultTavusFaceId(available: TavusFaceOption[]): string {
  return available[0]?.id ?? defaultLabTavusFaceId();
}
