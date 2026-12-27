"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { text } from "@/app/actions/form-state";
import { applyTo, BEING_ERASED, createLink, findOrCreateCandidate, interviewEnded } from "@/lib/ats/candidates";
import { interviewOrigin, interviewUrl } from "@/lib/ats/links";
import { requestMissingMatch } from "@/lib/ats/match-service";
import { linkState } from "@/lib/ats/stages";
import { requireRecruiter } from "@/lib/auth/dal";
import { completeSession, createSession, deleteSession, getJob, getSession } from "@/lib/db";
import { candidatesAvailable } from "@/lib/db/ats";
import { candidateIdentity } from "@/lib/db/helpers";
import type { InterviewSession } from "@/lib/db/types";
import { sendInviteEmail } from "@/lib/email/invite";
import { candidateDisplayName, candidateIdentitySchema, spokenAddress } from "@/lib/interview/greeting";

export interface InviteState {
  error?: string;
  notice?: string;
  link?: string;
  email?: string;
  sessionId?: string;
  maxAttempts?: number;
  emailed?: boolean;
  /** « Monsieur Dupont »: how the interviewer will greet the candidate. */
  greetedAs?: string;
  /** What the recruiter typed, so that an error does not empty the form. */
  values?: Record<string, string>;
}

const reserveSchema = z.object({
  jobId: z.string().min(1),
  email: z.email("Indiquez un e-mail valide.").max(254, "Indiquez un e-mail valide."),
  maxAttempts: z.coerce.number().int().min(1).max(5),
  candidate: candidateIdentitySchema,
});

/** Creates the candidate if needed, the application, then the interview link. Does not send e-mail yet. */
export async function reserveInvite(_previous: InviteState, formData: FormData): Promise<InviteState> {
  const recruiter = await requireRecruiter();
  const values = Object.fromEntries(
    ["civility", "first_name", "last_name", "email", "max_attempts"].map((name) => [name, text(formData, name)]),
  );
  const parsed = reserveSchema.safeParse({
    jobId: text(formData, "jobId"),
    email: values.email.toLowerCase(),
    maxAttempts: values.max_attempts || "1",
    candidate: { civility: values.civility, first_name: values.first_name, last_name: values.last_name },
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Vérifiez les informations du candidat.", values };
  }

  const job = await getJob(recruiter.agency.id, parsed.data.jobId);
  if (!job || job.status !== "open") {
    return { error: "Ce poste n'accepte pas de nouveaux entretiens (il est introuvable ou fermé).", values };
  }

  const { email, candidate: identity, maxAttempts } = parsed.data;
  let session: InterviewSession | null;
  if (candidatesAvailable()) {
    const { candidate } = await findOrCreateCandidate(recruiter.agency.id, { ...identity, email, phone: null });
    if (candidate.erasing_at) return { error: BEING_ERASED, values };
    const application = await applyTo(candidate, job);
    await requestMissingMatch(application);
    session = await createLink({ application, candidate, job, identity, maxAttempts });
  } else {
    session = await createSession(recruiter.agency.id, {
      jobId: job.id, candidateEmail: email, candidateLabel: candidateDisplayName(identity), candidate: identity, maxAttempts,
    });
  }
  if (!session) return { error: "Impossible de créer l’invitation pour ce poste.", values };

  const link = interviewUrl(await interviewOrigin(), session.token);
  refresh();
  return {
    link,
    email,
    greetedAs: spokenAddress(identity) ?? undefined,
    sessionId: session.id,
    maxAttempts: session.max_attempts,
  };
}

const CLOSED: Partial<Record<ReturnType<typeof linkState>, string>> = {
  expired: "Ce lien a expiré : prolongez-le ou créez-en un nouveau.",
  revoked: "Ce lien est annulé : créez-en un nouveau.",
  used: "L’entretien a déjà eu lieu avec ce lien : créez-en un nouveau.",
};

const sendSchema = z.object({
  sessionId: z.string().min(1),
});

/** Sends the invitation e-mail for an already created interview link. */
export async function sendReservedInvite(_previous: InviteState, formData: FormData): Promise<InviteState> {
  const recruiter = await requireRecruiter();
  const previous: InviteState = {
    link: text(formData, "link") || undefined,
    email: text(formData, "email") || undefined,
    sessionId: text(formData, "sessionId") || undefined,
    maxAttempts: Number(text(formData, "maxAttempts") || 0) || undefined,
  };

  const parsed = sendSchema.safeParse({ sessionId: text(formData, "sessionId") });
  if (!parsed.success) {
    return { ...previous, error: "Invitation introuvable." };
  }

  const session = await getSession(recruiter.agency.id, parsed.data.sessionId);
  if (!session) {
    return { ...previous, error: "Ce lien n’est plus disponible." };
  }
  if (!session.candidate_email) {
    return { ...previous, error: "Aucun e-mail associé à cette invitation." };
  }

  const closed = CLOSED[linkState(session)];
  if (closed) return { ...previous, error: closed };

  const job = await getJob(recruiter.agency.id, session.job_id);
  if (!job) return { ...previous, error: "Poste introuvable." };

  const link = interviewUrl(await interviewOrigin(), session.token);
  const emailResult = await sendInviteEmail({
    to: session.candidate_email,
    agencyName: recruiter.agency.name,
    jobTitle: job.title,
    interviewUrl: link,
    candidate: candidateIdentity(session),
    maxAttempts: session.max_attempts,
    expiresAt: session.expires_at,
  });

  const base: InviteState = {
    link,
    email: session.candidate_email,
    sessionId: session.id,
    maxAttempts: session.max_attempts,
  };

  if (emailResult.sent) {
    return { ...base, emailed: true, notice: `E-mail envoyé à ${session.candidate_email}.` };
  }
  if (emailResult.reason === "missing_key") {
    return {
      ...base,
      notice: "E-mail non envoyé (RESEND_API_KEY manquant). Copiez le lien.",
    };
  }
  return {
    ...base,
    notice: `Envoi échoué : ${emailResult.detail ?? "erreur d’envoi"}.`,
  };
}

/** Closes an interview the candidate left open, and builds the report from what was said. */
export async function closeSession(formData: FormData): Promise<void> {
  const recruiter = await requireRecruiter();
  const session = await getSession(recruiter.agency.id, text(formData, "id"));
  if (session && session.status !== "completed" && (await completeSession(session.token, "left"))) {
    await interviewEnded(session);
  }
  refresh();
}

/** Deletes an interview with its transcript and report. There is no undo. */
export async function removeSession(formData: FormData): Promise<void> {
  const recruiter = await requireRecruiter();
  await deleteSession(recruiter.agency.id, text(formData, "id"));
  redirect("/recruiter/sessions");
}
