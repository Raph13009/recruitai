"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { text, type FormState } from "@/app/actions/form-state";
import { requireOwner } from "@/lib/auth/dal";
import { getJob, jobBrief, setJobStatus, upsertJob } from "@/lib/db";
import { formatEur } from "@/lib/format";
import { BriefError, generateJobFromBrief, type GenerateJobFromBriefInput } from "@/lib/interview/generate-job-from-brief";
import { parseKeyPoints } from "@/lib/interview/key-points";
import { isIsoDate, jobFactsSchema, type JobFacts } from "@/lib/job";
import { MAX_SALARY_NOTE } from "@/lib/job-limits";
import { loadPackSectionSnapshots } from "@/lib/prompt-packs/assemble";
import { jobPack } from "@/lib/prompt-packs/registry";
import {
  checkedOverrides, isLockedSection, withLockedSections, type PromptSectionKey,
} from "@/lib/prompt-packs/sections";
import { rateLimit } from "@/lib/rate-limit";

const titleSchema = z.string().min(2, "Donnez un intitulé au poste.").max(120, "120 caractères au plus.");
const optional = (max: number) => z.string().max(max, `${max} caractères au plus.`).transform((v) => v || null);

/** « 12,50 » is an hourly rate. Anything else is kept as it is written: « 38 000 € brut par an ». */
const salarySchema = z.string().max(MAX_SALARY_NOTE, `${MAX_SALARY_NOTE} caractères au plus.`).transform((value, ctx) => {
  if (!value) return { hourly: null, note: null };
  const amount = value.match(/^(\d+(?:[.,]\d+)?)\s*(?:€|euros?)?\s*(?:(?:\/|par|de l['’])\s*h(?:eure)?)?$/i);
  if (!amount) return { hourly: null, note: value };
  const hourly = Number(amount[1].replace(",", "."));
  if (hourly > 1 && hourly < 1000) return { hourly, note: null };
  ctx.addIssue({ code: "custom", message: "Précisez la période, par exemple « 38 000 € brut par an »." });
  return z.NEVER;
});

const formSchema = z.object({
  job_title: titleSchema,
  location: optional(120),
  contract: optional(200),
  salary: salarySchema,
  working_hours: z
    .string()
    .transform((v) => v.split(/\n|;/).map((slot) => slot.trim()).filter(Boolean))
    .refine((slots) => slots.length <= 4, "Indiquez quatre créneaux au plus, un par ligne."),
  tasks: optional(800),
  experience: optional(400),
  start: z.string().refine((v) => !v || v === "next_monday" || isIsoDate(v), "Choisissez une date de début.").transform((v) => v || null),
  status: z.enum(["draft", "open", "closed"]),
  fictional: z.boolean(),
});

const reviewSchema = z.object({ job_title: titleSchema, tasks: optional(800), context: optional(6000) });

function fieldErrorsOf(error: z.ZodError): Record<string, string> {
  const fieldErrors: Record<string, string> = {};
  for (const issue of error.issues) fieldErrors[String(issue.path[0])] ??= issue.message;
  return fieldErrors;
}

/** A new title replaces the spoken one, which was made for the old one. */
const withTitle = (facts: JobFacts, title: string): JobFacts =>
  facts.job_origin === "brief_import" && title !== facts.job_title
    ? { ...facts, job_title: title, job_title_spoken: undefined }
    : { ...facts, job_title: title };

/** The PDF or the pasted text, depending on what the form shows. */
async function briefOf(formData: FormData): Promise<Pick<GenerateJobFromBriefInput, "text" | "pdf">> {
  if (formData.get("source") === "text") return { text: text(formData, "brief_text") };
  const file = formData.get("brief_pdf");
  if (!(file instanceof File) || file.size <= 0) throw new BriefError("Choisissez un fichier PDF.");
  return { pdf: { bytes: Buffer.from(await file.arrayBuffer()) } };
}

/** Creates a job from a PDF or a text. It is open at once: the review that follows is optional. */
export async function createJobFromBrief(_previous: FormState, formData: FormData): Promise<FormState> {
  const recruiter = await requireOwner();
  if (!rateLimit(`job-brief:${recruiter.agency.id}`, 20, 10 * 60_000)) {
    return { error: "Trop de créations de postes en peu de temps. Réessayez dans quelques minutes." };
  }
  let jobId: string;
  try {
    const facts = await generateJobFromBrief({ agencyName: recruiter.agency.name, ...(await briefOf(formData)) });
    const job = await upsertJob(recruiter.agency.id, { facts, status: "open", create: true });
    if (!job) return { error: "Enregistrement du poste impossible." };
    jobId = job.id;
  } catch (err) {
    if (err instanceof BriefError) return { error: err.message };
    console.error("[createJobFromBrief]", err);
    return { error: "La création du poste a échoué. Réessayez dans un instant." };
  }
  redirect(`/recruiter/jobs/${jobId}/review`);
}

/** Saves what the recruiter corrected on the review screen. */
export async function saveJobReview(_previous: FormState, formData: FormData): Promise<FormState> {
  const recruiter = await requireOwner();
  const id = text(formData, "id");
  const parsed = reviewSchema.safeParse({
    job_title: text(formData, "job_title"), tasks: text(formData, "tasks"), context: text(formData, "context"),
  });
  const points = parseKeyPoints(formData.getAll("key_points").map(String));
  if (!parsed.success || "error" in points) {
    return {
      error: "Certains champs sont à corriger.",
      fieldErrors: {
        ...(parsed.success ? {} : fieldErrorsOf(parsed.error)),
        ...("error" in points ? { key_points: points.error } : {}),
      },
    };
  }
  const existing = id ? await getJob(recruiter.agency.id, id) : null;
  // The context of a catalog job is a whole section of its pack: this form does not replace it.
  if (existing?.facts.job_origin !== "brief_import") return { error: "Ce poste est introuvable." };
  const { job_title, tasks, context } = parsed.data;
  const stored = existing.facts.prompt_overrides;
  const facts = jobFactsSchema.parse({
    ...withTitle(existing.facts, job_title),
    tasks,
    key_points: points.keyPoints,
    prompt_overrides: withLockedSections(
      { ...stored, v: 1, sections: { ...stored?.sections, job_context: context ?? "" } }, stored,
    ),
  });
  const job = await upsertJob(recruiter.agency.id, { id, facts, status: existing.status });
  if (!job) return { error: "Ce poste est introuvable." };
  redirect(`/recruiter/jobs/${job.id}`);
}

/** Saves the subjects that the interviewer must ask about. */
export async function saveKeyPoints(_previous: FormState, formData: FormData): Promise<FormState> {
  const recruiter = await requireOwner();
  const id = text(formData, "id");
  const points = parseKeyPoints(formData.getAll("key_points").map(String));
  if ("error" in points) return { fieldErrors: { key_points: points.error } };
  const existing = id ? await getJob(recruiter.agency.id, id) : null;
  if (!existing) return { error: "Ce poste est introuvable." };
  const facts = jobFactsSchema.parse({ ...existing.facts, key_points: points.keyPoints });
  if (!(await upsertJob(recruiter.agency.id, { id, facts, status: existing.status }))) {
    return { error: "Ce poste est introuvable." };
  }
  refresh();
  return { ok: true, message: "Points clés enregistrés." };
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
    working_hours: text(formData, "working_hours"),
    tasks: text(formData, "tasks"),
    experience: text(formData, "experience"),
    start_mode: startMode,
    start_date: text(formData, "start_date"),
    status: text(formData, "status") || "open",
    fictional: formData.get("fictional") ? "on" : "",
  };

  const parsed = formSchema.safeParse({
    ...values,
    start: startMode === "date" ? values.start_date || "missing" : startMode === "next_monday" ? "next_monday" : "",
    fictional: values.fictional === "on",
  });
  if (!parsed.success) {
    return { fieldErrors: fieldErrorsOf(parsed.error), values, error: "Certains champs sont à corriger." };
  }

  const existing = await getJob(recruiter.agency.id, id);
  if (!existing) return { error: "Ce poste est introuvable.", values };
  const data = parsed.data;
  const { hourly, note } = data.salary;
  const sameSalary = hourly !== null && hourly === existing.facts.salary_gross_hourly_eur;
  const facts = jobFactsSchema.parse({
    // The form does not show the key points and the prompt pack.
    ...withTitle(existing.facts, data.job_title),
    agency: recruiter.agency.name,
    location: data.location,
    contract: data.contract,
    salary_gross_hourly_eur: hourly,
    // The form shows the rate only: a longer wording from the brief is kept with it.
    salary_note: sameSalary && existing.facts.salary_note
      ? existing.facts.salary_note
      : hourly ? `${formatEur(hourly)} brut de l'heure, hors éventuelles indemnités légales applicables` : note,
    working_hours: data.working_hours,
    tasks: data.tasks,
    experience: data.experience,
    start_date_rule: data.start,
    disclaimer: data.fictional ? "Toutes les informations de ce poste sont fictives." : "",
  });

  // "draft" only exists on jobs of the beta: it can be kept, not chosen.
  const status = data.status === "draft" ? existing.status : data.status;
  const job = await upsertJob(recruiter.agency.id, { id, facts, status });
  if (!job) return { error: "Ce poste est introuvable.", values };
  redirect(`/recruiter/jobs/${job.id}`);
}

/** Opens or closes a job, including the drafts of the beta. */
export async function changeJobStatus(formData: FormData): Promise<void> {
  const recruiter = await requireOwner();
  const status = z.enum(["open", "closed"]).safeParse(text(formData, "status"));
  if (!status.success) return;
  await setJobStatus(recruiter.agency.id, text(formData, "id"), status.data);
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
  const facts = jobFactsSchema.parse(withTitle(existing.facts, title));
  const job = await upsertJob(recruiter.agency.id, { id, facts, status: existing.status });
  if (!job) return { error: "Enregistrement impossible.", values };
  refresh();
  return { ok: true, message: "Titre enregistré.", values: { job_title: title } };
}

/**
 * Saves the opening and the job sections of the interviewer's instructions. The base rules are never read
 * from the form: the lock does not depend on what the page shows.
 */
export async function saveJobPrompt(_previous: FormState, formData: FormData): Promise<FormState> {
  const recruiter = await requireOwner();
  const id = text(formData, "id");
  const existing = id ? await getJob(recruiter.agency.id, id) : null;
  if (!existing) return { error: "Ce poste est introuvable." };
  const pack = jobPack(jobBrief(existing));
  const snapshot = pack && loadPackSectionSnapshots(pack);
  if (!snapshot) return { error: "Ce poste n’a pas d’instructions modifiables." };

  const stored = existing.facts.prompt_overrides;
  const save = async (prompt_overrides: JobFacts["prompt_overrides"]) => {
    const facts = jobFactsSchema.parse({ ...existing.facts, prompt_overrides });
    return upsertJob(recruiter.agency.id, { id, facts, status: existing.status });
  };

  if (formData.get("reset_all") === "1") {
    // Our rules and our opening come back. What describes the job has no original to go back to.
    const kept = existing.facts.job_origin === "brief_import" ? { v: 1, sections: stored?.sections } : undefined;
    if (!(await save(withLockedSections(kept, undefined)))) return { error: "Enregistrement impossible." };
    refresh();
    return { ok: true, message: "Les instructions d’origine sont rétablies." };
  }

  const values: Record<string, string> = {};
  const changed = (field: string, original: string) => {
    const typed = (values[field] = text(formData, field));
    return typed && typed !== original.trim() ? typed : undefined;
  };
  const opening = formData.has("opening_template")
    ? changed("opening_template", snapshot.defaultOpeningTemplate)
    : stored?.opening_template;
  const sections: Partial<Record<PromptSectionKey, string>> = {};
  for (const { key, defaultBody } of snapshot.sections) {
    if (isLockedSection(key)) continue;
    // A field that the page did not send is not a field that the recruiter emptied.
    sections[key] = formData.has(`section_${key}`) ? changed(`section_${key}`, defaultBody) : stored?.sections?.[key];
  }
  const checked = checkedOverrides({ v: 1, opening_template: opening, sections }, stored);
  if ("error" in checked) return { error: checked.error, values };
  if (!(await save(checked.overrides))) {
    return { error: "Enregistrement impossible.", values };
  }
  refresh();
  return { ok: true, message: "Instructions enregistrées.", values };
}
