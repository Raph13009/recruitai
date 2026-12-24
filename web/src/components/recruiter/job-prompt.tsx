import { JobPromptPanel } from "@/components/recruiter/job-prompt-editor";
import { resolveSystemInstruction } from "@/lib/interview/system-instruction";
import type { JobBrief } from "@/lib/job";
import { loadPackSectionSnapshots } from "@/lib/prompt-packs/assemble";
import { jobPack } from "@/lib/prompt-packs/registry";

/** The instructions of the interviewer for one job, as they are sent, and what can be changed in them. */
export function JobPrompt({ jobId, brief, persona }: { jobId: string; brief: JobBrief; persona: string }) {
  const pack = jobPack(brief);
  const snapshot = pack && loadPackSectionSnapshots(pack, brief.prompt_overrides);
  if (!snapshot) return null;
  return (
    <JobPromptPanel
      jobId={jobId}
      openingTemplate={snapshot.openingTemplate}
      defaultOpeningTemplate={snapshot.defaultOpeningTemplate}
      sections={snapshot.sections.map((s) => (s.locked ? { ...s, body: s.body.replaceAll("{persona}", persona) } : s))}
      assembledPreview={resolveSystemInstruction(brief, persona)}
    />
  );
}
