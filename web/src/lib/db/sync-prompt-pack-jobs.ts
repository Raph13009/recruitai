import "server-only";
import type { Job, JobStatus } from "@/lib/db/types";
import type { JobFacts } from "@/lib/job";
import { listPromptPacks, promptPackJobFacts } from "@/lib/prompt-packs/registry";
import { jobMatchesPromptPack, promptPackJobId } from "@/lib/scenarios";

export type PromptPackJobWriter = {
  listJobs: (agencyId: string) => Promise<Job[]>;
  upsertJob: (agencyId: string, input: { id?: string; facts: JobFacts; status?: JobStatus; create?: boolean }) => Promise<Job | null>;
  deleteJobs: (agencyId: string, jobIds: string[]) => Promise<void>;
};

function isBriefImport(job: Job): boolean {
  return (job.facts as { job_origin?: string }).job_origin === "brief_import";
}

/**
 * One catalog job row per prompt pack. Never touches jobs created from a client brief.
 */
export async function syncPromptPackJobs(
  agencyId: string,
  agencyName: string,
  writer: PromptPackJobWriter,
): Promise<void> {
  const jobs = await writer.listJobs(agencyId);

  for (const pack of listPromptPacks()) {
    const facts = promptPackJobFacts(pack, agencyName);
    const stableId = promptPackJobId(agencyId, pack.id);
    // Ignore brief_import jobs that reuse the same pack id for section defaults.
    const matches = jobs
      .filter((j) => !isBriefImport(j) && jobMatchesPromptPack(j, pack))
      .sort((a, b) => a.created_at.localeCompare(b.created_at));

    const keep = matches.find((j) => j.id === stableId) ?? matches[0];
    const dropIds = matches.filter((j) => j.id !== keep?.id).map((j) => j.id);
    if (dropIds.length) await writer.deleteJobs(agencyId, dropIds);

    if (keep) {
      // Never clobber title / prompt_overrides / fiche custom — only ensure pack ids stay set.
      await writer.upsertJob(agencyId, {
        id: keep.id,
        facts: {
          ...facts,
          ...keep.facts,
          agency: agencyName,
          prompt_pack_id: pack.id,
          scenario_id: pack.id,
          job_title: keep.facts.job_title || pack.title,
          location: keep.facts.location || pack.location,
        },
        status: keep.status === "closed" ? "closed" : "open",
      });
    } else {
      await writer.upsertJob(agencyId, {
        id: stableId,
        facts: { ...facts, agency: agencyName },
        status: "open",
        create: true,
      });
    }
  }
}
