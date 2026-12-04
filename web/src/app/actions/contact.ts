"use server";

import { EMPTY_FORM, text, type FormState } from "@/app/actions/form-state";
import { sendContactEmail } from "@/lib/email/contact";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function valuesFrom(formData: FormData): Record<string, string> {
  return {
    name: text(formData, "name"),
    email: text(formData, "email"),
    company: text(formData, "company"),
    phone: text(formData, "phone"),
    kind: text(formData, "kind") || "contact",
    message: text(formData, "message"),
  };
}

/** Public contact / devis form → Resend → CONTACT_TO. */
export async function submitContact(_prev: FormState, formData: FormData): Promise<FormState> {
  try {
    const values = valuesFrom(formData);
    const fieldErrors: Record<string, string> = {};

    if (values.name.length < 2) fieldErrors.name = "Indiquez votre nom.";
    if (!EMAIL_RE.test(values.email)) fieldErrors.email = "E-mail invalide.";
    if (values.message.length < 10) fieldErrors.message = "Décrivez un peu votre besoin (10 caractères minimum).";
    if (values.kind !== "contact" && values.kind !== "devis") fieldErrors.kind = "Choix invalide.";

    // Honeypot: bots fill "website"
    if (text(formData, "website")) {
      return { ok: true, message: "Merci, votre message a bien été envoyé.", values: {} };
    }

    if (Object.keys(fieldErrors).length > 0) {
      return { fieldErrors, values, error: "Vérifiez les champs du formulaire." };
    }

    const result = await sendContactEmail({
      name: values.name,
      email: values.email,
      company: values.company || undefined,
      phone: values.phone || undefined,
      kind: values.kind as "contact" | "devis",
      message: values.message,
    });

    if (!result.sent) {
      console.error("[contact] send failed", result.reason, result.detail);
      if (result.reason === "missing_key") {
        return {
          error: "L’envoi d’e-mails n’est pas configuré pour le moment. Écrivez-nous à raphaellevy027@gmail.com.",
          values,
        };
      }
      return {
        error: "L’envoi a échoué. Réessayez dans un instant ou écrivez à raphaellevy027@gmail.com.",
        values,
      };
    }

    return {
      ok: true,
      message: "Merci — votre message est parti. Nous vous répondons rapidement.",
      values: {},
    };
  } catch (err) {
    console.error("[contact] unexpected", err);
    return {
      error: "Une erreur est survenue. Écrivez-nous à raphaellevy027@gmail.com.",
      values: valuesFrom(formData),
    };
  }
}
