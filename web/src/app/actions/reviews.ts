"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { text, type FormState } from "@/app/actions/form-state";
import { requireRecruiter } from "@/lib/auth/dal";
import { getReport, getSession } from "@/lib/db";
import { saveNotes as storeNotes, setReviewLevel, type ReviewedAttempt } from "@/lib/db/replay";
import { CRITERIA, HUMAN_LEVELS, MAX_NOTES } from "@/lib/interview/criteria";

const NOT_FOUND = "Entretien introuvable.";
const NOT_SAVED = "L’enregistrement a échoué. Réessayez.";
const CHANGED_MEANWHILE = "Ces notes ont été modifiées entre-temps. Votre texte n’est pas enregistré.";

const attemptSchema = z.object({ session: z.string().min(1), attempt: z.coerce.number().int().min(1).max(5) });

/** The attempt named by the form when it belongs to the recruiter's agency. Any role may review it. */
async function ownAttempt(formData: FormData): Promise<ReviewedAttempt | null> {
  const recruiter = await requireRecruiter();
  const parsed = attemptSchema.safeParse({ session: text(formData, "session"), attempt: text(formData, "attempt") });
  if (!parsed.success) return null;
  const session = await getSession(recruiter.agency.id, parsed.data.session);
  if (!session || !(await getReport(session.id, parsed.data.attempt))) return null;
  return {
    session_id: session.id, agency_id: recruiter.agency.id, attempt_number: parsed.data.attempt, updated_by: recruiter.id,
  };
}

/** Runs the save, then shows the current review, also when the save was refused. */
async function saving(attempt: ReviewedAttempt, save: () => Promise<FormState>): Promise<FormState> {
  try {
    const result = await save();
    refresh();
    return result;
  } catch (err) {
    console.error("[review] not saved", { session: attempt.session_id, err });
    return { error: NOT_SAVED };
  }
}

const levelSchema = z.object({
  criterion: z.enum(CRITERIA.map((c) => c.key)),
  /** Empty = back to the level of the AI. */
  level: z.enum(HUMAN_LEVELS).or(z.literal("")),
});

/** Sets or removes the recruiter's level of one criterion. The analysis itself does not change. */
export async function setCriterionLevel(_previous: FormState, formData: FormData): Promise<FormState> {
  const attempt = await ownAttempt(formData);
  if (!attempt) return { error: NOT_FOUND };
  const parsed = levelSchema.safeParse({ criterion: text(formData, "criterion"), level: text(formData, "level") });
  if (!parsed.success) return { error: "Choisissez une appréciation de la liste." };
  const { criterion, level } = parsed.data;
  return saving(attempt, async () => {
    await setReviewLevel(attempt, criterion, level || null);
    return { ok: true };
  });
}

const notesSchema = z.string().max(MAX_NOTES);
const versionSchema = z.string().regex(/^\d{1,9}$/).transform(Number);

/** Saves the free notes about one attempt, unless they changed since the recruiter loaded them. */
export async function saveNotes(_previous: FormState, formData: FormData): Promise<FormState> {
  const attempt = await ownAttempt(formData);
  if (!attempt) return { error: NOT_FOUND };
  // A form sends each line break as two characters. The limit counts what the recruiter typed.
  const notes = notesSchema.safeParse(text(formData, "notes").replace(/\r\n/g, "\n"));
  if (!notes.success) return { error: `Les notes sont limitées à ${MAX_NOTES} caractères.` };
  const loaded = versionSchema.safeParse(text(formData, "version"));
  if (!loaded.success) return { error: NOT_SAVED };
  return saving(attempt, async () => {
    const version = await storeNotes(attempt, notes.data, loaded.data);
    return version === null
      ? { error: CHANGED_MEANWHILE }
      : { ok: true, values: { notes: notes.data, version: String(version) } };
  });
}
