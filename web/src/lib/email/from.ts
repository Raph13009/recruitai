import "server-only";
import { env } from "@/lib/env";

/**
 * Resend "from" header: keeps the verified mailbox from RESEND_FROM,
 * but shows `displayName` (e.g. agency name) instead of RecruitAI / Siveva.
 */
export function resendFromAddress(displayName?: string): string {
  const configured = env.resendFrom().trim();
  const match = configured.match(/^(.*?)\s*<([^>]+)>\s*$/);
  const email = (match ? match[2] : configured).trim();
  const fallback = (match?.[1] ?? "Siveva").trim().replace(/^"|"$/g, "");
  const raw = (displayName?.trim() || fallback || "Siveva").replace(/[<>\r\n"]/g, "").slice(0, 80);
  const name = raw || "Siveva";
  return `${name} <${email}>`;
}
