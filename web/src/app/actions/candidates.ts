"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { text, type FormState } from "@/app/actions/form-state";
import type { InviteState } from "@/app/actions/sessions";
import {
  applyTo, BEING_ERASED, candidateLabel, completeCandidate, contacted, createLink, findOrCreateCandidate,
} from "@/lib/ats/candidates";
import { normalizePhone } from "@/lib/ats/cv";
import { eraseCandidateData } from "@/lib/ats/erase";
import { endOfParisDay, isAllowedExpiry, MAX_LINK_DAYS } from "@/lib/ats/expiry";
import { interviewOrigin, interviewUrl } from "@/lib/ats/links";
import { isMatchRunning, requestMatches, requestMissingMatch } from "@/lib/ats/match-service";
import { DEFAULT_LINK_DAYS, linkState, STAGES, type Stage } from "@/lib/ats/stages";
import type { ActionResult } from "@/lib/ats/views";
import { requireRecruiter } from "@/lib/auth/dal";
import { canManageAgency } from "@/lib/auth/permissions";
import { getJob, getSession } from "@/lib/db";
import {
  getApplication, getCandidate, listCvs, updateApplication, updateCandidate, updateLink,
} from "@/lib/db/ats";
import { DuplicateEmailError } from "@/lib/db/ats/types";
import { candidateIdentitySchema, CIVILITIES, optionalName, spokenAddress } from "@/lib/interview/greeting";

// Import of one CV: POST /api/recruiter/candidates/import, multipart with `file` and an optional `jobId`.
// The answer is an ImportResult. The browser sends one file per request, a few at a time.
// CV file: GET /api/recruiter/candidates/[id]/cv

const refused = (error: string): ActionResult => ({ ok: false, error });
const UNKNOWN_CANDIDATE = "Ce candidat est introuvable, ou en cours de suppression définitive.";
const UNKNOWN_APPLICATION = "Cette candidature est introuvable.";
const UNKNOWN_JOB = "Ce poste est introuvable ou fermé.";
const UNKNOWN_LINK = "Ce lien est introuvable.";

const id = z.guid();
const email = z.string().trim().toLowerCase().max(254, "Indiquez un e-mail valide.").pipe(z.email("Indiquez un e-mail valide."));
const none = z.literal("").transform(() => null);

const detailsSchema = z.object({
  civility: z.enum(["", "unspecified", ...CIVILITIES], "Choisissez la civilité.")
    .transform((c) => (c === "" || c === "unspecified" ? null : c)),
  first_name: optionalName,
  last_name: optionalName,
});

const typed = (form: FormData, names: string[]) => Object.fromEntries(names.map((name) => [name, text(form, name)]));

/** The errors of a form, by field. */
function formErrors(error: z.ZodError, values: Record<string, string>): FormState {
  const fieldErrors: Record<string, string> = {};
  for (const issue of error.issues) fieldErrors[String(issue.path[0])] ??= issue.message;
  return { error: "Vérifiez les informations du candidat.", fieldErrors, values };
}

/** Fields: jobId (optional), email (required), civility, first_name, last_name (optional). */
export async function addCandidate(_previous: FormState, form: FormData): Promise<FormState> {
  const { agency } = await requireRecruiter();
  const values = typed(form, ["email", "civility", "first_name", "last_name"]);
  const parsed = detailsSchema.extend({ email }).safeParse(values);
  if (!parsed.success) return formErrors(parsed.error, values);

  const jobId = text(form, "jobId");
  const job = id.safeParse(jobId).success ? await getJob(agency.id, jobId) : null;
  if (jobId && job?.status !== "open") return { error: UNKNOWN_JOB, values };

  const { candidate: found, created } = await findOrCreateCandidate(agency.id, { ...parsed.data, phone: null });
  if (!created && !job && !found.erasing_at) {
    const fieldErrors = { email: `Cet e-mail est déjà celui de ${candidateLabel(found)}.` };
    return { error: "Ce candidat existe déjà.", fieldErrors, values };
  }
  const { civility, first_name, last_name } = parsed.data;
  const candidate = created ? found : await completeCandidate(found, { civility, first_name, last_name });
  if (!candidate) return { error: BEING_ERASED, values };
  const application = await applyTo(candidate, job);
  await requestMissingMatch(application);
  refresh();
  return {
    ok: true,
    message: created ? "Candidat ajouté." : `${candidateLabel(candidate)} existait déjà : sa fiche est rattachée au poste.`,
  };
}

/** Fields: id, email, phone, civility, first_name, last_name. */
export async function updateCandidateDetails(_previous: FormState, form: FormData): Promise<FormState> {
  const { agency } = await requireRecruiter();
  const values = typed(form, ["email", "phone", "civility", "first_name", "last_name"]);
  const phone = z.string().transform((value, ctx) => {
    const number = normalizePhone(value);
    if (value && !number) ctx.addIssue("Indiquez un numéro de téléphone valide.");
    return number;
  });
  const parsed = detailsSchema.extend({ email: none.or(email), phone }).safeParse(values);
  if (!parsed.success) return formErrors(parsed.error, values);

  const candidateId = text(form, "id");
  try {
    const saved = id.safeParse(candidateId).success && (await updateCandidate(agency.id, candidateId, parsed.data));
    if (!saved) return { error: UNKNOWN_CANDIDATE, values };
  } catch (err) {
    if (!(err instanceof DuplicateEmailError)) throw err;
    const fieldErrors = { email: "Un autre candidat de l’agence a déjà cet e-mail." };
    return { error: "Vérifiez les informations du candidat.", fieldErrors, values };
  }
  refresh();
  return { ok: true, message: "Fiche enregistrée." };
}

export async function moveApplication(applicationId: string, stage: Stage): Promise<ActionResult> {
  const { agency } = await requireRecruiter();
  const parsed = z.object({ applicationId: id, stage: z.enum(STAGES) }).safeParse({ applicationId, stage });
  if (!parsed.success) return refused(UNKNOWN_APPLICATION);
  const application = await getApplication(agency.id, applicationId);
  if (!application) return refused(UNKNOWN_APPLICATION);
  if (application.stage !== parsed.data.stage) {
    // A decision is a contact: the person must not be erased just after it.
    const last_contact_at = new Date().toISOString();
    if (!(await updateCandidate(agency.id, application.candidate_id, { last_contact_at }))) return refused(BEING_ERASED);
    await updateApplication(agency.id, applicationId, { stage: parsed.data.stage, stage_changed_at: new Date().toISOString() });
  }
  refresh();
  return { ok: true };
}

export async function attachToJob(candidateId: string, jobId: string): Promise<ActionResult> {
  const { agency } = await requireRecruiter();
  if (!id.safeParse(candidateId).success) return refused(UNKNOWN_CANDIDATE);
  const [candidate, job] = await Promise.all([
    getCandidate(agency.id, candidateId), id.safeParse(jobId).success ? getJob(agency.id, jobId) : null,
  ]);
  if (!candidate) return refused(UNKNOWN_CANDIDATE);
  if (job?.status !== "open") return refused(UNKNOWN_JOB);
  // An archived candidate also comes back: it would not appear on the board of the job.
  if (!(await updateCandidate(agency.id, candidate.id, contacted()))) return refused(BEING_ERASED);
  const application = await applyTo(candidate, job);
  await requestMissingMatch(application);
  refresh();
  return { ok: true };
}

const linkSchema = z.object({
  candidate: candidateIdentitySchema,
  days: z.coerce.number("Choisissez une durée.").int().min(1, "Choisissez au moins 1 jour.")
    .max(MAX_LINK_DAYS, `Un lien ne peut pas durer plus de ${MAX_LINK_DAYS} jours.`),
  maxAttempts: z.coerce.number().int().min(1).max(5),
});

/** Fields: applicationId, civility, first_name, last_name, days (default 7), max_attempts. */
export async function createInterviewLink(_previous: InviteState, form: FormData): Promise<InviteState> {
  const { agency } = await requireRecruiter();
  const values = typed(form, ["civility", "first_name", "last_name", "days", "max_attempts"]);
  const { civility, first_name, last_name } = values;
  const parsed = linkSchema.safeParse({
    candidate: { civility, first_name, last_name },
    days: values.days || DEFAULT_LINK_DAYS,
    maxAttempts: values.max_attempts || 1,
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Vérifiez les informations du candidat.", values };
  }

  const applicationId = text(form, "applicationId");
  const application = id.safeParse(applicationId).success ? await getApplication(agency.id, applicationId) : null;
  if (!application) return { error: UNKNOWN_APPLICATION, values };
  const [candidate, job] = await Promise.all([
    getCandidate(agency.id, application.candidate_id),
    application.job_id ? getJob(agency.id, application.job_id) : null,
  ]);
  if (!candidate) return { error: UNKNOWN_CANDIDATE, values };
  if (candidate.erasing_at) return { error: BEING_ERASED, values };
  if (!candidate.email) return { error: "Ajoutez d’abord l’e-mail du candidat dans sa fiche.", values };
  if (job?.status !== "open") return { error: "Le candidat doit être rattaché à un poste ouvert.", values };

  const { days, maxAttempts, candidate: identity } = parsed.data;
  const session = await createLink({ application, candidate, job, identity, days, maxAttempts });
  if (!session) return { error: "Impossible de créer le lien pour ce poste.", values };
  refresh();
  return {
    link: interviewUrl(await interviewOrigin(), session.token),
    email: candidate.email,
    greetedAs: spokenAddress(identity) ?? undefined,
    sessionId: session.id,
    maxAttempts: session.max_attempts,
  };
}

/** `expiresOn` is a Paris date (YYYY-MM-DD): the link works until the end of that day. */
export async function changeLinkExpiry(sessionId: string, expiresOn: string): Promise<ActionResult> {
  const { agency } = await requireRecruiter();
  if (!z.string().safeParse(expiresOn).success || !isAllowedExpiry(expiresOn)) {
    return refused(`Choisissez une date entre aujourd’hui et dans ${MAX_LINK_DAYS} jours.`);
  }
  const session = id.safeParse(sessionId).success ? await getSession(agency.id, sessionId) : null;
  if (!session) return refused(UNKNOWN_LINK);
  const state = linkState(session);
  if (state === "used") return refused("L’entretien a déjà eu lieu avec ce lien.");
  if (state === "revoked") return refused("Ce lien est annulé. Créez-en un nouveau.");
  await updateLink(agency.id, sessionId, { expires_at: endOfParisDay(expiresOn) });
  refresh();
  return { ok: true };
}

export async function revokeLink(sessionId: string): Promise<ActionResult> {
  const { agency } = await requireRecruiter();
  const session = id.safeParse(sessionId).success ? await getSession(agency.id, sessionId) : null;
  if (!session) return refused(UNKNOWN_LINK);
  const state = linkState(session);
  if (state === "used") return refused("L’entretien a déjà eu lieu avec ce lien.");
  if (state !== "revoked") await updateLink(agency.id, sessionId, { revoked_at: new Date().toISOString() });
  refresh();
  return { ok: true };
}

export async function refreshMatch(applicationId: string): Promise<ActionResult> {
  const { agency } = await requireRecruiter();
  const application = id.safeParse(applicationId).success ? await getApplication(agency.id, applicationId) : null;
  if (!application) return refused(UNKNOWN_APPLICATION);
  if (!application.job_id) return refused("Rattachez d’abord le candidat à un poste.");
  if (!(await listCvs(agency.id, [application.candidate_id])).length) return refused("Ajoutez d’abord le CV du candidat.");
  if (!isMatchRunning(application) && !(await requestMatches(agency.id, [application]))) {
    return refused("Trop de comparaisons demandées. Réessayez dans quelques minutes.");
  }
  refresh();
  return { ok: true };
}

export async function setArchived(candidateId: string, archived: boolean): Promise<ActionResult> {
  const { agency } = await requireRecruiter();
  const parsed = z.object({ candidateId: id, archived: z.boolean() }).safeParse({ candidateId, archived });
  const saved = parsed.success &&
    (await updateCandidate(agency.id, candidateId, { archived_at: parsed.data.archived ? new Date().toISOString() : null }));
  if (!saved) return refused(UNKNOWN_CANDIDATE);
  refresh();
  return { ok: true };
}

/** Erases the person: record, CVs, applications, interviews, reports and videos. There is no undo. */
export async function eraseCandidate(candidateId: string): Promise<ActionResult> {
  const { agency, role } = await requireRecruiter();
  if (!canManageAgency(role)) return refused("Seul un responsable de l’agence peut supprimer définitivement un candidat.");
  if (!id.safeParse(candidateId).success) return refused(UNKNOWN_CANDIDATE);
  try {
    if (!(await eraseCandidateData(agency.id, candidateId))) return refused(UNKNOWN_CANDIDATE);
  } catch (err) {
    console.error("[candidates] erasure failed", { candidate: candidateId, err });
    return refused(
      "Toutes les données n’ont pas pu être supprimées. La suppression reprendra automatiquement la nuit prochaine. " +
      "Vous pouvez aussi réessayer dans quelques minutes.",
    );
  }
  refresh();
  return { ok: true };
}
