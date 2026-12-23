"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { text, type FormState } from "@/app/actions/form-state";
import { isSupportAdmin, requireOwner, requireSupportAdmin } from "@/lib/auth/dal";
import { getJob, listDraftJobsForAdmin, setJobStatus, upsertJob } from "@/lib/db";
import { sendDraftJobReviewEmail } from "@/lib/email/draft-job";
import { formatEur } from "@/lib/format";
import { generateJobFromBrief } from "@/lib/interview/generate-job-from-brief";
import { isIsoDate, jobFactsSchema } from "@/lib/job";
import { loadPackSectionSnapshots } from "@/lib/prompt-packs/assemble";
import { PROMPT_SECTION_KEYS, sanitizePromptOverrides } from "@/lib/prompt-packs/sections";

const MAX_PDF_BYTES = 8 * 1024 * 1024;

const formSchema = z.object({
  job_title: z.string().min(2, "Donnez un intitulé au poste.").max(120),
  location: z.string().min(2, "Indiquez le lieu de travail.").max(120),
  contract: z.string().min(2, "Décrivez le contrat (durée, type).").max(200),
  salary: z
    .string()
    .transform((v) => Number(v.replace(",", ".").replace(/[^\d.]/g, "")))
    .refine((n) => Number.isFinite(n) && n > 0 && n < 1000, "Indiquez un salaire horaire brut, par exemple 12,50."),
  working_hours: z
    .string()
    .transform((v) => v.split(/\n|;/).map((slot) => slot.trim()).filter(Boolean))
    .refine((slots) => slots.length >= 1 && slots.length <= 4, "Indiquez de 1 à 4 créneaux, un par ligne."),
  tasks: z.string().min(2, "Décrivez les tâches en une phrase.").max(400),
  experience: z.string().min(2, "Indiquez l'expérience attendue (ou « Débutants acceptés »).").max(200),
  start: z.string().refine((v) => v === "next_monday" || isIsoDate(v), "Choisissez une date de début."),
  status: z.enum(["draft", "open", "closed"]),
  fictional: z.boolean(),
});

/**
 * Creates a beta draft job from PDF (Gemini → fiche + 8 briques).
 * Stays draft until platform admin (CONTACT_TO) approves.
 */
export async function createJobFromBriefPdf(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const recruiter = await requireOwner();
  const file = formData.get("brief_pdf");
  if (!(file instanceof File) || file.size <= 0) {
    return {
      error: "Choisissez un fichier PDF.",
      fieldErrors: { brief_pdf: "PDF requis." },
    };
  }
  if (file.size > MAX_PDF_BYTES) {
    return { error: "PDF trop volumineux (8 Mo max)." };
  }
  const mime = file.type || "application/pdf";
  if (!mime.includes("pdf") && !file.name.toLowerCase().endsWith(".pdf")) {
    return {
      error: "Importez un fichier PDF.",
      fieldErrors: { brief_pdf: "Format PDF uniquement." },
    };
  }

  let jobId: string;
  try {
    const { facts } = await generateJobFromBrief({
      agencyName: recruiter.agency.name,
      pdf: {
        bytes: Buffer.from(await file.arrayBuffer()),
        mimeType: "application/pdf",
        fileName: file.name,
      },
    });
    const job = await upsertJob(recruiter.agency.id, {
      facts,
      status: "draft",
      create: true,
    });
    if (!job) return { error: "Enregistrement du poste impossible." };
    jobId = job.id;
    void sendDraftJobReviewEmail({
      jobId: job.id,
      jobTitle: job.title,
      location: job.location,
      agencyName: recruiter.agency.name,
      recruiterName: recruiter.full_name,
      recruiterEmail: recruiter.email,
    });
  } catch (err) {
    const message =
      err instanceof Error && err.message
        ? err.message
        : "La génération a échoué. Réessayez avec un autre PDF.";
    console.error("[createJobFromBriefPdf]", err);
    return { error: message };
  }
  redirect(`/recruiter/jobs/${jobId}`);
}

/**
 * Platform admin approves a beta draft → open (same inbox account as support tickets).
 */
export async function approveDraftJob(formData: FormData): Promise<FormState> {
  await requireSupportAdmin();
  const jobId = text(formData, "jobId");
  if (!jobId) return { error: "Poste introuvable." };
  const drafts = await listDraftJobsForAdmin();
  const draft = drafts.find((j) => j.id === jobId);
  if (!draft) return { error: "Ce brouillon n’existe plus (déjà traité)." };
  const updated = await setJobStatus(draft.agency_id, draft.id, "open");
  if (!updated) return { error: "Impossible d’ouvrir ce poste." };
  refresh();
  return { ok: true, message: `Poste ouvert : ${updated.title}` };
}

/** Platform admin rejects a beta draft → closed. */
export async function rejectDraftJob(formData: FormData): Promise<FormState> {
  await requireSupportAdmin();
  const jobId = text(formData, "jobId");
  if (!jobId) return { error: "Poste introuvable." };
  const drafts = await listDraftJobsForAdmin();
  const draft = drafts.find((j) => j.id === jobId);
  if (!draft) return { error: "Ce brouillon n’existe plus (déjà traité)." };
  const updated = await setJobStatus(draft.agency_id, draft.id, "closed");
  if (!updated) return { error: "Impossible de refuser ce poste." };
  refresh();
  return { ok: true, message: `Poste refusé : ${updated.title}` };
}

/** Updates an existing job sheet (fiche fields). */
export async function saveJob(_previous: FormState, formData: FormData): Promise<FormState> {
  const recruiter = await requireOwner();
  const id = text(formData, "id") || undefined;
  if (!id) return { error: "Poste introuvable." };
  const startMode = text(formData, "start_mode");
  const values = {
    job_title: text(formData, "job_title"),
    location: text(formData, "location"),
    contract: text(formData, "contract"),
    salary: text(formData, "salary"),
    working_hours: String(formData.get("working_hours") ?? "").trim(),
    tasks: text(formData, "tasks"),
    experience: text(formData, "experience"),
    start_mode: startMode,
    start_date: text(formData, "start_date"),
    status: text(formData, "status") || "open",
    fictional: formData.get("fictional") ? "on" : "",
  };

  const parsed = formSchema.safeParse({
    ...values,
    start: startMode === "date" ? values.start_date : "next_monday",
    fictional: values.fictional === "on",
  });
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) fieldErrors[String(issue.path[0])] ??= issue.message;
    return { fieldErrors, values, error: "Certains champs sont à corriger." };
  }

  const existing = await getJob(recruiter.agency.id, id);
  if (!existing) return { error: "Ce poste est introuvable.", values };
  const data = parsed.data;
  const facts = jobFactsSchema.parse({
    // The form does not show the key points and the prompt pack.
    ...existing.facts,
    agency: recruiter.agency.name,
    job_title: data.job_title,
    location: data.location,
    contract: data.contract,
    salary_gross_hourly_eur: data.salary,
    salary_note: `${formatEur(data.salary)} brut de l'heure, hors éventuelles indemnités légales applicables`,
    working_hours: data.working_hours,
    tasks: data.tasks,
    experience: data.experience,
    start_date_rule: data.start,
    disclaimer: data.fictional ? "Toutes les informations de ce poste sont fictives." : "",
  });

  const job = await upsertJob(recruiter.agency.id, { id, facts, status: data.status });
  if (!job) return { error: "Ce poste est introuvable.", values };
  redirect(`/recruiter/jobs/${job.id}`);
}

/**
 * Opens or closes a job. Draft → open is reserved for platform admin (bêta).
 * Agency owners may close an open job, or reopen a closed one — not self-approve drafts.
 */
export async function changeJobStatus(formData: FormData): Promise<void> {
  const recruiter = await requireOwner();
  const status = z.enum(["draft", "open", "closed"]).safeParse(text(formData, "status"));
  if (!status.success) return;
  const id = text(formData, "id");
  const existing = await getJob(recruiter.agency.id, id);
  if (!existing) return;
  if (existing.status === "draft" && status.data === "open" && !isSupportAdmin(recruiter)) {
    return;
  }
  if (existing.status === "draft" && status.data === "draft") return;
  await setJobStatus(recruiter.agency.id, id, status.data);
  refresh();
}

/** Updates only the job title (kept in sync on facts.job_title). */
export async function saveJobTitle(_previous: FormState, formData: FormData): Promise<FormState> {
  const recruiter = await requireOwner();
  const id = text(formData, "id");
  const title = text(formData, "job_title");
  const values = { job_title: title };
  if (!id) return { error: "Poste introuvable.", values };
  if (title.length < 2 || title.length > 120) {
    return { fieldErrors: { job_title: "Intitulé entre 2 et 120 caractères." }, values, error: "Corrigez l’intitulé." };
  }
  const existing = await getJob(recruiter.agency.id, id);
  if (!existing) return { error: "Ce poste est introuvable.", values };
  const facts = jobFactsSchema.parse({
    ...existing.facts,
    job_title: title,
  });
  const job = await upsertJob(recruiter.agency.id, { id, facts, status: existing.status });
  if (!job) return { error: "Enregistrement impossible.", values };
  refresh();
  return { ok: true, message: "Titre enregistré.", values: { job_title: title } };
}

/**
 * Saves versioned prompt section overrides for a pack-backed job.
 * Only known section keys are accepted — the assembly order stays intact.
 */
export async function saveJobPrompt(_previous: FormState, formData: FormData): Promise<FormState> {
  const recruiter = await requireOwner();
  const id = text(formData, "id");
  if (!id) return { error: "Poste introuvable." };

  const existing = await getJob(recruiter.agency.id, id);
  if (!existing) return { error: "Ce poste est introuvable." };
  if (!existing.facts.prompt_pack_id && !existing.facts.scenario_id) {
    return { error: "Ce poste n’a pas de système de prompts éditable." };
  }

  const resetAll = formData.get("reset_all") === "1";
  const values: Record<string, string> = {};
  let overrides = undefined as ReturnType<typeof sanitizePromptOverrides>;

  if (!resetAll) {
    const packId = existing.facts.prompt_pack_id ?? existing.facts.scenario_id;
    const snapshot = packId ? loadPackSectionSnapshots(packId) : null;
    if (!snapshot) return { error: "Pack de prompts introuvable." };

    const opening = String(formData.get("opening_template") ?? "");
    values.opening_template = opening;
    const sections: Record<string, string> = {};
    for (const key of PROMPT_SECTION_KEYS) {
      const body = String(formData.get(`section_${key}`) ?? "");
      values[`section_${key}`] = body;
      const def = snapshot.sections.find((s) => s.key === key)?.defaultBody.trim() ?? "";
      const trimmed = body.trim();
      // Only persist a section when it differs from the pack default — keeps assembly stable.
      if (trimmed && trimmed !== def) sections[key] = body;
    }
    const openingTrimmed = opening.trim();
    const openingOverride =
      openingTrimmed && openingTrimmed !== snapshot.defaultOpeningTemplate.trim()
        ? openingTrimmed
        : undefined;
    overrides = sanitizePromptOverrides({
      v: 1,
      opening_template: openingOverride,
      sections: Object.keys(sections).length ? sections : undefined,
    });
  }

  const facts = jobFactsSchema.parse({
    ...existing.facts,
    prompt_overrides: overrides,
  });

  const job = await upsertJob(recruiter.agency.id, { id, facts, status: existing.status });
  if (!job) return { error: "Enregistrement impossible.", values };
  refresh();
  return {
    ok: true,
    message: resetAll ? "Prompts rétablis sur le pack d’origine." : "Système de prompts enregistré.",
    values,
  };
}
