import "server-only";
import { Resend } from "resend";
import { env } from "@/lib/env";

export interface ContactEmailInput {
  name: string;
  email: string;
  company?: string;
  phone?: string;
  kind: "contact" | "devis";
  message: string;
}

export type ContactEmailResult =
  | { sent: true; id: string }
  | { sent: false; reason: "missing_key" | "send_failed"; detail?: string };

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export function buildContactEmail(input: ContactEmailInput): {
  subject: string;
  text: string;
  html: string;
} {
  const label = input.kind === "devis" ? "Demande de devis" : "Contact";
  const subject = `[Siveva] ${label} — ${input.name}${input.company ? ` (${input.company})` : ""}`;
  const text = [
    `${label} reçu via siveva.com`,
    ``,
    `Nom : ${input.name}`,
    `E-mail : ${input.email}`,
    input.company ? `Société : ${input.company}` : null,
    input.phone ? `Téléphone : ${input.phone}` : null,
    ``,
    `Message :`,
    input.message,
  ]
    .filter((line): line is string => line !== null)
    .join("\n");

  const rows = [
    ["Nom", input.name],
    ["E-mail", input.email],
    input.company ? ["Société", input.company] : null,
    input.phone ? ["Téléphone", input.phone] : null,
  ].filter((row): row is [string, string] => row !== null);

  const html = `<!DOCTYPE html>
<html lang="fr">
<body style="margin:0;padding:0;background:#f4f1ea;font-family:system-ui,-apple-system,sans-serif;color:#16212b;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f1ea;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" style="max-width:560px;background:#fffdf8;border-radius:16px;padding:32px 28px;border:1px solid #e5e0d6;">
          <tr>
            <td>
              <p style="margin:0 0 4px;font-size:13px;letter-spacing:0.04em;text-transform:uppercase;color:#2f6b4f;">Siveva</p>
              <h1 style="margin:0 0 20px;font-size:22px;line-height:1.25;font-weight:600;">${escapeHtml(label)}</h1>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:15px;line-height:1.5;">
                ${rows
                  .map(
                    ([k, v]) => `<tr>
                  <td style="padding:6px 0;color:#6b7280;width:120px;vertical-align:top;">${escapeHtml(k)}</td>
                  <td style="padding:6px 0;">${escapeHtml(v)}</td>
                </tr>`,
                  )
                  .join("")}
              </table>
              <p style="margin:20px 0 8px;font-size:13px;letter-spacing:0.04em;text-transform:uppercase;color:#6b7280;">Message</p>
              <p style="margin:0;font-size:15px;line-height:1.6;white-space:pre-wrap;">${escapeHtml(input.message)}</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return { subject, text, html };
}

/** Sends a contact / devis lead to CONTACT_TO (default Raphael). */
export async function sendContactEmail(input: ContactEmailInput): Promise<ContactEmailResult> {
  const built = buildContactEmail(input);
  const key = env.resendApiKey();
  if (!key) {
    console.info("[email] RESEND_API_KEY missing — contact form not sent.");
    return { sent: false, reason: "missing_key" };
  }
  try {
    const resend = new Resend(key);
    const { data, error } = await resend.emails.send({
      from: env.resendFrom(),
      to: [env.contactTo()],
      replyTo: input.email,
      subject: built.subject,
      text: built.text,
      html: built.html,
    });
    if (error || !data?.id) {
      return { sent: false, reason: "send_failed", detail: error?.message };
    }
    return { sent: true, id: data.id };
  } catch (err) {
    return {
      sent: false,
      reason: "send_failed",
      detail: err instanceof Error ? err.message : "unknown",
    };
  }
}
