import { createHash, timingSafeEqual } from "node:crypto";
import { fail } from "@/lib/api";
import { eraseOldCandidates, eraseOldInterviews, removeUnknownCvFiles } from "@/lib/ats/erase";
import { env } from "@/lib/env";
import { runRecordingSweep } from "@/lib/recording/lifecycle";

export const maxDuration = 300;

const digest = (value: string) => createHash("sha256").update(value).digest();

/** One cleanup must not stop the others. */
const attempt = <T>(name: string, run: () => Promise<T>): Promise<T | null> =>
  run().catch((err) => {
    console.error(`[cron] cleanup of the ${name} failed`, err);
    return null;
  });

/** Daily cleanup of the interview videos and of the old candidates. Vercel Cron sends the secret. */
export async function GET(req: Request) {
  const secret = env.cronSecret();
  const given = req.headers.get("authorization") ?? "";
  if (!secret || !timingSafeEqual(digest(given), digest(`Bearer ${secret}`))) return fail("Non autorisé.", 401);
  const videos = await attempt("videos", runRecordingSweep);
  const candidates = await attempt("candidates", eraseOldCandidates);
  const interviews = await attempt("interviews", eraseOldInterviews);
  const cv_files = await attempt("CV files", removeUnknownCvFiles);
  if (!videos || !candidates || !interviews || !cv_files) return fail("Nettoyage interrompu.", 500);
  return Response.json({ ...videos, candidates, interviews, cv_files });
}
