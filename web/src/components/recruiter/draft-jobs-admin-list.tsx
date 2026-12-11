"use client";

import { useActionState } from "react";
import { CheckIcon, Loader2Icon, XIcon } from "lucide-react";
import { EMPTY_FORM, type FormState } from "@/app/actions/form-state";
import { approveDraftJob, rejectDraftJob } from "@/app/actions/jobs";
import { JobStatusBadge } from "@/components/recruiter/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { DraftJobAdminRow } from "@/lib/db/types";
import { formatDateTime } from "@/lib/format";

function ApproveForm({ jobId }: { jobId: string }) {
  const [state, action, pending] = useActionState(
    async (_prev: FormState, fd: FormData): Promise<FormState> => approveDraftJob(fd),
    EMPTY_FORM,
  );
  return (
    <form action={action} className="inline">
      <input type="hidden" name="jobId" value={jobId} />
      <Button type="submit" size="sm" disabled={pending}>
        {pending ? <Loader2Icon className="animate-spin" /> : <CheckIcon />}
        Approuver
      </Button>
      {state.error && <p className="mt-1 text-xs text-destructive">{state.error}</p>}
      {state.ok && state.message && (
        <p className="mt-1 text-xs text-muted-foreground">{state.message}</p>
      )}
    </form>
  );
}

function RejectForm({ jobId }: { jobId: string }) {
  const [state, action, pending] = useActionState(
    async (_prev: FormState, fd: FormData): Promise<FormState> => rejectDraftJob(fd),
    EMPTY_FORM,
  );
  return (
    <form action={action} className="inline">
      <input type="hidden" name="jobId" value={jobId} />
      <Button type="submit" size="sm" variant="outline" disabled={pending}>
        {pending ? <Loader2Icon className="animate-spin" /> : <XIcon />}
        Refuser
      </Button>
      {state.error && <p className="mt-1 text-xs text-destructive">{state.error}</p>}
    </form>
  );
}

export function DraftJobsAdminList({ drafts }: { drafts: DraftJobAdminRow[] }) {
  if (drafts.length === 0) {
    return (
      <p className="rounded-xl border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
        Aucun poste en attente de validation.
      </p>
    );
  }

  return (
    <ul className="space-y-3">
      {drafts.map((job) => (
        <li key={job.id} className="rounded-xl border px-4 py-4">
          <div className="flex flex-wrap items-center gap-2">
            <JobStatusBadge status={job.status} />
            <Badge variant="outline">bêta</Badge>
            <span className="text-xs text-muted-foreground">{formatDateTime(job.created_at)}</span>
          </div>
          <p className="mt-2 font-medium">{job.title}</p>
          <p className="text-sm text-muted-foreground">
            <span className="font-medium text-foreground">{job.agency_name}</span>
            {" · "}
            {job.location}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <ApproveForm jobId={job.id} />
            <RejectForm jobId={job.id} />
          </div>
        </li>
      ))}
    </ul>
  );
}
