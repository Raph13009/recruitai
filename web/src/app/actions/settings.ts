"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { text, type FormState } from "@/app/actions/form-state";
import { requireOwner } from "@/lib/auth/dal";
import { isAccentColor } from "@/lib/branding";
import {
  assertBrandingImage,
  removeAgencyAsset,
  uploadAgencyAsset,
  type BrandingKind,
} from "@/lib/branding/storage";
import { getAgency, updateAgency, updateAgencyBranding, updateInterviewer } from "@/lib/db";
import { agencyFaceById, isAgencyTavusFaceId } from "@/lib/tavus/faces-shared";

const interviewerSchema = z.object({
  avatar_id: z.string().min(1, "Choisissez un visage."),
  avatar_preview_url: z.union([z.url({ protocol: /^https$/ }), z.literal("")]),
});

/** Who the candidates meet: integrated visio interviewer (face picks name + voice). */
export async function saveInterviewer(_previous: FormState, formData: FormData): Promise<FormState> {
  const recruiter = await requireOwner();
  const parsed = interviewerSchema.safeParse({
    avatar_id: text(formData, "avatar_id"),
    avatar_preview_url: text(formData, "avatar_preview_url"),
  });
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) fieldErrors[String(issue.path[0])] ??= issue.message;
    return { fieldErrors, error: "Certains réglages sont à corriger." };
  }
  const data = parsed.data;
  if (!isAgencyTavusFaceId(data.avatar_id)) {
    return { fieldErrors: { avatar_id: "Visage non disponible." }, error: "Certains réglages sont à corriger." };
  }
  const face = agencyFaceById(data.avatar_id)!;
  await updateInterviewer(recruiter.agency.id, {
    persona_name: face.name,
    // Kept for schema / audio fallback; the full visio stack owns the actual voice.
    voice: "Aoede",
    video_enabled: true,
    avatar_id: face.id,
    avatar_name: face.name,
    avatar_preview_url: data.avatar_preview_url || null,
  });
  refresh();
  return { ok: true };
}

const agencySchema = z.object({ name: z.string().min(2, "Indiquez le nom de l'agence.").max(80) });

export async function saveAgency(_previous: FormState, formData: FormData): Promise<FormState> {
  const recruiter = await requireOwner();
  const values = { name: text(formData, "name") };
  const parsed = agencySchema.safeParse(values);
  if (!parsed.success) return { fieldErrors: { name: parsed.error.issues[0].message }, values };
  await updateAgency(recruiter.agency.id, parsed.data);
  refresh();
  return { ok: true, values };
}

const BRANDING_FIELDS = [
  { kind: "logo", url: "logo_url" },
  { kind: "banner", url: "banner_url" },
] as const satisfies readonly { kind: BrandingKind; url: "logo_url" | "banner_url" }[];

/** Agency branding shown to candidates: accent color, logo and banner. */
export async function saveBranding(_previous: FormState, formData: FormData): Promise<FormState> {
  const recruiter = await requireOwner();
  const agencyId = recruiter.agency.id;
  const accent = text(formData, "accent_color");
  if (!isAccentColor(accent)) {
    return { fieldErrors: { accent_color: "Choisissez une couleur #RRGGBB." }, error: "Certains réglages sont à corriger." };
  }

  const current = await getAgency(agencyId);
  if (!current) return { error: "Agence introuvable." };

  // Validate every file before touching storage.
  const uploads: { kind: BrandingKind; url: "logo_url" | "banner_url"; file: File }[] = [];
  const removals: typeof BRANDING_FIELDS[number][] = [];
  const fieldErrors: Record<string, string> = {};
  for (const field of BRANDING_FIELDS) {
    const file = formData.get(field.kind);
    if (file instanceof File && file.size > 0) {
      const problem = assertBrandingImage(file, field.kind);
      if (problem) fieldErrors[field.kind] = problem;
      else uploads.push({ ...field, file });
    } else if (formData.get(`remove_${field.kind}`) === "1") {
      removals.push(field);
    }
  }
  if (Object.keys(fieldErrors).length) return { fieldErrors, error: "Certains réglages sont à corriger." };

  const next = { ...current.branding, accent_color: accent };
  try {
    for (const { kind, url, file } of uploads) next[url] = await uploadAgencyAsset(agencyId, kind, file);
    for (const { kind, url } of removals) {
      await removeAgencyAsset(agencyId, kind);
      next[url] = null;
    }
  } catch {
    return { error: "Impossible d'enregistrer les images. Réessayez." };
  }
  await updateAgencyBranding(agencyId, next);
  refresh();
  return { ok: true };
}
