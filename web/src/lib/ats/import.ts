import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import {
  applyTo, BEING_ERASED, candidateLabel, completeCandidate, findOrCreateCandidate, isKept,
} from "@/lib/ats/candidates";
import { CV_PROMPT, CV_RESPONSE_SCHEMA, isPdf, MAX_CV_BYTES, validateCv, type ReadCv } from "@/lib/ats/cv";
import { requestMatches } from "@/lib/ats/match-service";
import type { ImportResult } from "@/lib/ats/views";
import { getJob } from "@/lib/db";
import {
  addCv, deleteCandidate, deleteCv, fillCandidate, findCandidateByEmail, getCandidate, listApplications, listCvs,
} from "@/lib/db/ats";
import { DuplicateEmailError, type Candidate } from "@/lib/db/ats/types";
import type { Job } from "@/lib/db/types";
import { ConfigError } from "@/lib/env";
import { generateGeminiJson } from "@/lib/gemini/generate";
import { candidateFilesPrefix, replayStorage } from "@/lib/recording/storage";

export const failedImport = (message: string): ImportResult => ({ status: "failed", message });

const cleanFilename = (name: string) =>
  (name.split(/[/\\]/).at(-1) ?? "").replace(/\p{C}/gu, "").trim().slice(-200) || "cv.pdf";

async function readCv(bytes: Uint8Array): Promise<ReadCv | null> {
  const answer = await generateGeminiJson({
    instruction: CV_PROMPT, schema: CV_RESPONSE_SCHEMA, temperature: 0,
    pdf: { bytes: Buffer.from(bytes), mimeType: "application/pdf" },
  });
  return validateCv(JSON.parse(answer));
}

class ErasedError extends Error {}

/** The CV was sent for one candidate, and its e-mail is the one of another. */
class OtherPersonError extends Error {}

/** The candidate for whom the CV was sent. Read again: reading the CV took time, and the record can have changed. */
async function givenCandidate(agencyId: string, id: string, { email }: ReadCv): Promise<Candidate> {
  const [candidate, owner] = await Promise.all([
    getCandidate(agencyId, id), email ? findCandidateByEmail(agencyId, email) : null,
  ]);
  if (!candidate) throw new ErasedError();
  if (owner && owner.id !== id) throw new OtherPersonError();
  return candidate;
}

/** Saves the CV and its application. When a step fails, nothing of this import is left. */
async function save(
  agencyId: string, cv: ReadCv, file: { name: string; bytes: Uint8Array }, job: Job | null, candidateId: string | null,
): Promise<{ candidate: Candidate; created: boolean }> {
  const { profile, ...details } = cv;
  const { candidate, created } = candidateId
    ? { candidate: await givenCandidate(agencyId, candidateId, cv), created: false }
    : await findOrCreateCandidate(agencyId, { ...details, civility: null });
  if (candidate.erasing_at) throw new ErasedError();
  const id = randomUUID();
  const storage = replayStorage();
  const file_key = storage && `${candidateFilesPrefix(agencyId, candidate.id)}${id}.pdf`;
  try {
    if (storage && file_key) await storage.put(file_key, file.bytes, "application/pdf");
    await addCv({
      id, agency_id: agencyId, candidate_id: candidate.id, filename: cleanFilename(file.name),
      size_bytes: file.bytes.length, file_key,
      first_name: cv.first_name, last_name: cv.last_name, profile, created_at: new Date().toISOString(),
    });
    // Before the application: an e-mail taken in the meantime must stop the import while it can still be undone.
    if (cv.email && !candidate.email) {
      await fillCandidate(agencyId, candidate.id, { email: cv.email }).catch((err) => {
        throw err instanceof DuplicateEmailError ? new OtherPersonError() : err;
      });
    }
    if (job) await applyTo(candidate, job);
    // Known for a job already: the CV is not one more application.
    else if (!(await listApplications(agencyId, { candidateIds: [candidate.id] })).length) await applyTo(candidate, null);
    if (!(await isKept(candidate))) throw new ErasedError();
  } catch (err) {
    if (storage && file_key) {
      await storage.remove([file_key]).catch((e) => console.error("[cv] file left behind", { file_key, err: e }));
    }
    await deleteCv(agencyId, id);
    // Another import may have added its CV to the new candidate in the meantime.
    // A record being erased belongs to the erasure.
    if (created && !(err instanceof ErasedError) && !(await listCvs(agencyId, [candidate.id])).length) {
      await deleteCandidate(agencyId, candidate.id);
    }
    throw err;
  }
  if (created) return { candidate, created };
  const { first_name, last_name, phone } = details;
  const completed = await completeCandidate(candidate, { first_name, last_name, phone }).catch((err) => {
    console.error("[cv] record not completed", { candidate: candidate.id, err });
    return null;
  });
  return { candidate: completed ?? candidate, created };
}

/** What the recruiter reads when the CV was sent for one candidate. */
function attachedMessage(candidate: Candidate, cv: ReadCv, hadEmail: boolean): string {
  const added = `Le CV a été ajouté à la fiche de ${candidateLabel(candidate)}`;
  if (!candidate.email) return `${added}. Il n’indique pas d’e-mail : complétez la fiche.`;
  if (!cv.email || cv.email === candidate.email) return hadEmail ? `${added}.` : `${added}, avec son e-mail.`;
  return `${added}. Attention, il indique un autre e-mail (${cv.email}) : la fiche garde ${candidate.email}.`;
}

/**
 * Creates a candidate from a CV, or adds the CV to the candidate who already has this e-mail. With `candidateId`, the
 * CV belongs to this candidate, whatever its e-mail, unless this e-mail is the one of another candidate. Never throws.
 */
export async function importCv(
  agencyId: string, file: { name: string; bytes: Uint8Array }, jobId: string | null, candidateId: string | null = null,
): Promise<ImportResult> {
  if (file.bytes.length > MAX_CV_BYTES) return failedImport("Ce fichier dépasse 4 Mo. Allégez le PDF, puis réessayez.");
  if (!isPdf(file.bytes)) return failedImport("Ce fichier n’est pas un PDF. Enregistrez le CV en PDF, puis réessayez.");

  let cv: ReadCv | null;
  try {
    const job = jobId ? await getJob(agencyId, jobId) : null;
    if (jobId && job?.status !== "open") return failedImport("Ce poste est introuvable ou fermé.");
    const given = candidateId && z.guid().safeParse(candidateId).success ? await getCandidate(agencyId, candidateId) : null;
    if (candidateId && !given) return failedImport("Ce candidat est introuvable.");
    if (given?.erasing_at) return failedImport(BEING_ERASED);

    try {
      cv = await readCv(file.bytes);
    } catch (err) {
      console.error("[cv] not read", err);
      return failedImport(
        err instanceof ConfigError
          ? "La lecture automatique des CV n’est pas disponible. Ajoutez le candidat à la main."
          : "Le CV n’a pas pu être lu. Réessayez dans quelques minutes, et vérifiez que le PDF s’ouvre sans mot de passe.",
      );
    }
    if (!cv) return failedImport("Ce document ne ressemble pas à un CV, ou son texte est illisible.");

    const { candidate, created } = await save(agencyId, cv, file, job, given?.id ?? null);
    await listApplications(agencyId, { candidateIds: [candidate.id] })
      .then((applications) => requestMatches(agencyId, applications))
      .catch((err) => console.error("[match] not started", { candidate: candidate.id, err }));

    const label = candidateLabel(candidate);
    const result = { candidateId: candidate.id, label };
    if (given) return { ...result, status: "merged", message: attachedMessage(candidate, cv, given.email !== null) };
    if (!created) return { ...result, status: "merged", message: `Le CV a été ajouté à la fiche de ${label}, qui existait déjà.` };
    if (!candidate.email) {
      return { ...result, status: "incomplete", message: "Candidat créé, mais le CV n’indique pas d’e-mail : complétez sa fiche." };
    }
    return { ...result, status: "created", message: "Candidat créé." };
  } catch (err) {
    if (err instanceof ErasedError) return failedImport(BEING_ERASED);
    if (err instanceof OtherPersonError) {
      return failedImport("Rien n’a été ajouté : l’e-mail de ce CV est celui d’un autre candidat de votre agence. Vérifiez le fichier.");
    }
    console.error("[cv] not saved", err);
    return failedImport("Le CV n’a pas pu être enregistré. Réessayez dans quelques minutes.");
  }
}
