import "server-only";
import { Resend } from "resend";
import { env } from "@/lib/env";
import type { SupportTicketCategory } from "@/lib/db/types";

export interface SupportEmailInput {
  ticketId: string;
  category: SupportTicketCategory;
  subject: string;
  message: string;
  agencyName: string;
  recruiterName: string;
  recruiterEmail: string;
}

export type SupportEmailResult =
  | { sent: true; id: string }
  | { sent: false; reason: "missing_key" | "send_failed"; detail?: string };

const CATEGORY_LABEL: Record<SupportTicketCategory, string> = {
  bug: "Bug",
  access: "Problème d’accès",
  question: "Question",
  other: "Autre",
};

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export function buildSupportEmail(input: SupportEmailInput): {
  subject: string;
  text: string;
  html: string;
} {
  const categoryLabel = CATEGORY_LABEL[input.category];
  const subject = `[Siveva Support] ${categoryLabel} — ${input.agencyName} · ${input.subject}`;
  const text = [
    `Nouveau ticket support (#${input.ticketId.slice(0, 8)})`,
    ``,
    `Catégorie : ${categoryLabel}`,
    `Sujet : ${input.subject}`,
    `Agence : ${input.agencyName}`,
    `Recruteur : ${input.recruiterName} <${input.recruiterEmail}>`,
    ``,
    `Message :`,
    input.message,
  ].join("\n");

  const rows: [string, string][] = [
    ["Catégorie", categoryLabel],
    ["Agence", input.agencyName],
    ["Recruteur", `${input.recruiterName} (${input.recruiterEmail})`],
    ["Ticket", input.ticketId],
  ];

  const html = `<!DOCTYPE html>
<html lang="fr">
<body style="margin:0;padding:0;background:#f4f1ea;font-family:system-ui,-apple-system,sans-serif;color:#16212b;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f1ea;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" style="max-width:560px;background:#fffdf8;border-radius:16px;padding:32px 28px;border:1px solid #e5e0d6;">
          <tr>
            <td>
              <p style="margin:0 0 4px;font-size:13px;letter-spacing:0.04em;text-transform:uppercase;color:#2f6b4f;">Siveva Support</p>
              <h1 style="margin:0 0 20px;font-size:22px;line-height:1.25;font-weight:600;">${escapeHtml(input.subject)}</h1>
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

/** Notifies CONTACT_TO of a new support ticket. */
export async function sendSupportTicketEmail(input: SupportEmailInput): Promise<SupportEmailResult> {
  const built = buildSupportEmail(input);
  const key = env.resendApiKey();
  if (!key) {
    console.info("[email] RESEND_API_KEY missing — support ticket not emailed.");
    return { sent: false, reason: "missing_key" };
  }
  try {
    const resend = new Resend(key);
    const { data, error } = await resend.emails.send(
      {
        from: env.resendFrom(),
        to: [env.contactTo()],
        replyTo: input.recruiterEmail,
        subject: built.subject,
        text: built.text,
        html: built.html,
      },
      { idempotencyKey: `support-ticket/${input.ticketId}` },
    );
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
