import { JobPromptPanel } from "@/components/recruiter/job-prompt-editor";
import type { JobBrief } from "@/lib/job";
import { loadPackSectionSnapshots } from "@/lib/prompt-packs/assemble";
import { jobPack } from "@/lib/prompt-packs/registry";

/** The parts of the interview that this job can change. */
export function JobPrompt({ jobId, brief }: { jobId: string; brief: JobBrief; persona?: string }) {
  const pack = jobPack(brief);
  const snapshot = pack && loadPackSectionSnapshots(pack, brief.prompt_overrides);
  if (!snapshot) return null;
  return <JobPromptPanel jobId={jobId} sections={snapshot.sections} />;
}
