import "server-only";
import { text, type FormState } from "@/app/actions/form-state";
import type { CurrentRecruiter } from "@/lib/db/types";
import { upsertJob } from "@/lib/db";
import { BriefError, generateJobFromBrief, type GenerateJobFromBriefInput } from "@/lib/interview/generate-job-from-brief";
import { rateLimit } from "@/lib/rate-limit";

/** The PDF or the pasted text, depending on what the form shows. */
async function briefOf(formData: FormData): Promise<Pick<GenerateJobFromBriefInput, "text" | "pdf">> {
  if (formData.get("source") === "text") return { text: text(formData, "brief_text") };
  const file = formData.get("brief_pdf");
  if (!(file instanceof File)) throw new BriefError("Choisissez un fichier PDF.");
  const bytes = Buffer.from(await file.arrayBuffer());
  if (bytes.byteLength <= 0) throw new BriefError("Choisissez un fichier PDF.");
  return { pdf: { bytes } };
}

/** Creates a job from a PDF or a text. It is open at once: the job page is where it is checked. */
export async function createJobFromBriefFor(
  recruiter: CurrentRecruiter,
  formData: FormData,
): Promise<FormState & { redirectTo?: string }> {
  if (!rateLimit(`job-brief:${recruiter.agency.id}`, 20, 10 * 60_000)) {
    return { error: "Trop de créations de postes en peu de temps. Réessayez dans quelques minutes." };
  }
  try {
    const facts = await generateJobFromBrief({ agencyName: recruiter.agency.name, ...(await briefOf(formData)) });
    const job = await upsertJob(recruiter.agency.id, { facts, status: "open", create: true });
    if (!job) return { error: "Enregistrement du poste impossible." };
    return { redirectTo: `/recruiter/jobs/${job.id}` };
  } catch (err) {
    if (err instanceof BriefError) return { error: err.message };
    console.error("[createJobFromBrief]", err);
    return { error: "La création du poste a échoué. Réessayez dans un instant." };
  }
}
