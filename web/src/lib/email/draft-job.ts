import "server-only";
import { Resend } from "resend";
import { env } from "@/lib/env";

export interface DraftJobEmailInput {
  jobId: string;
  jobTitle: string;
  location: string;
  agencyName: string;
  recruiterName: string;
  recruiterEmail: string;
}

export type DraftJobEmailResult =
  | { sent: true; id: string }
  | { sent: false; reason: "missing_key" | "send_failed"; detail?: string };

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

/** Notifies CONTACT_TO that a beta draft job awaits approval. */
export async function sendDraftJobReviewEmail(input: DraftJobEmailInput): Promise<DraftJobEmailResult> {
  const subject = `[Siveva] Poste en attente — ${input.agencyName} · ${input.jobTitle}`;
  const text = [
    `Nouveau poste bêta à valider (#${input.jobId.slice(0, 8)})`,
    ``,
    `Titre : ${input.jobTitle}`,
    `Lieu : ${input.location}`,
    `Agence : ${input.agencyName}`,
    `Recruteur : ${input.recruiterName} <${input.recruiterEmail}>`,
    ``,
    `Ouvrez /recruiter/jobs/admin pour approuver ou refuser.`,
  ].join("\n");
  const html = `<!DOCTYPE html><html><body style="font-family:sans-serif;line-height:1.5">
<p><strong>Nouveau poste bêta à valider</strong></p>
<ul>
<li>Titre : ${escapeHtml(input.jobTitle)}</li>
<li>Lieu : ${escapeHtml(input.location)}</li>
<li>Agence : ${escapeHtml(input.agencyName)}</li>
<li>Recruteur : ${escapeHtml(input.recruiterName)} &lt;${escapeHtml(input.recruiterEmail)}&gt;</li>
</ul>
<p>Validez sur <code>/recruiter/jobs/admin</code>.</p>
</body></html>`;

  const key = env.resendApiKey();
  if (!key) {
    console.info("[email] RESEND_API_KEY missing — draft job not emailed.");
    return { sent: false, reason: "missing_key" };
  }
  try {
    const resend = new Resend(key);
    const { data, error } = await resend.emails.send(
      {
        from: env.resendFrom(),
        to: [env.contactTo()],
        replyTo: input.recruiterEmail,
        subject,
        text,
        html,
      },
      { idempotencyKey: `draft-job/${input.jobId}` },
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
