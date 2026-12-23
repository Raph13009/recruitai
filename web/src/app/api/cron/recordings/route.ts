import { createHash, timingSafeEqual } from "node:crypto";
import { fail } from "@/lib/api";
import { env } from "@/lib/env";
import { runRecordingSweep } from "@/lib/recording/lifecycle";

export const maxDuration = 300;

const digest = (value: string) => createHash("sha256").update(value).digest();

/** Daily cleanup of the interview videos. Vercel Cron sends the secret. */
export async function GET(req: Request) {
  const secret = env.cronSecret();
  const given = req.headers.get("authorization") ?? "";
  if (!secret || !timingSafeEqual(digest(given), digest(`Bearer ${secret}`))) return fail("Non autorisé.", 401);
  try {
    return Response.json(await runRecordingSweep());
  } catch (err) {
    console.error("[recordings] daily cleanup failed", err);
    return fail("Nettoyage interrompu.", 500);
  }
}
