"use server";

import { revalidatePath } from "next/cache";
import { text, type FormState } from "@/app/actions/form-state";
import { requireRecruiter, requireSupportAdmin } from "@/lib/auth/dal";
import { closeSupportTicket, createSupportTicket } from "@/lib/db";
import type { SupportTicketCategory } from "@/lib/db/types";
import { sendSupportTicketEmail } from "@/lib/email/support";

const CATEGORIES = new Set<SupportTicketCategory>(["bug", "access", "question", "other"]);

function parseCategory(value: string): SupportTicketCategory | null {
  return CATEGORIES.has(value as SupportTicketCategory) ? (value as SupportTicketCategory) : null;
}

/** Recruiter creates a support ticket → DB + email to CONTACT_TO. */
export async function submitSupportTicket(_prev: FormState, formData: FormData): Promise<FormState> {
  const recruiter = await requireRecruiter();
  const categoryRaw = text(formData, "category");
  const subject = text(formData, "subject");
  const message = text(formData, "message");
  const values = { category: categoryRaw, subject, message };
  const fieldErrors: Record<string, string> = {};

  const category = parseCategory(categoryRaw);
  if (!category) fieldErrors.category = "Choisissez une catégorie.";
  if (subject.length < 3) fieldErrors.subject = "Sujet trop court (3 caractères minimum).";
  if (subject.length > 120) fieldErrors.subject = "Sujet trop long (120 caractères max).";
  if (message.length < 10) fieldErrors.message = "Décrivez le problème (10 caractères minimum).";
  if (message.length > 5000) fieldErrors.message = "Message trop long (5000 caractères max).";

  if (Object.keys(fieldErrors).length > 0) {
    return { fieldErrors, values, error: "Vérifiez les champs du formulaire." };
  }

  const ticket = await createSupportTicket({
    agencyId: recruiter.agency.id,
    recruiterId: recruiter.id,
    category: category!,
    subject,
    message,
  });

  const emailResult = await sendSupportTicketEmail({
    ticketId: ticket.id,
    category: ticket.category,
    subject: ticket.subject,
    message: ticket.message,
    agencyName: recruiter.agency.name,
    recruiterName: recruiter.full_name,
    recruiterEmail: recruiter.email,
  });
  if (!emailResult.sent) {
    console.error("[support] email failed", emailResult.reason, emailResult.detail);
  }

  revalidatePath("/recruiter/support");
  revalidatePath("/recruiter/support/admin");

  return {
    ok: true,
    message: emailResult.sent
      ? "Ticket envoyé. Nous vous répondons rapidement."
      : "Ticket enregistré. L’e-mail de notification n’a pas pu partir, mais on a bien reçu votre demande en base.",
    values: {},
  };
}

/** Platform admin closes a ticket (optional short message for the recruiter history). */
export async function closeSupportTicketAction(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireSupportAdmin();
  const ticketId = text(formData, "ticketId");
  const closureMessage = text(formData, "closureMessage");

  if (!ticketId) return { error: "Ticket introuvable." };
  if (closureMessage.length > 1000) {
    return { error: "Message de clôture trop long (1000 caractères max)." };
  }

  const closed = await closeSupportTicket(ticketId, closureMessage || null);
  if (!closed) return { error: "Impossible de fermer ce ticket (déjà fermé ou introuvable)." };

  revalidatePath("/recruiter/support");
  revalidatePath("/recruiter/support/admin");
  return { ok: true, message: "Ticket fermé." };
}
