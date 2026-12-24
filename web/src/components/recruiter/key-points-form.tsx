"use client";

import { useActionState } from "react";
import { CheckIcon, Loader2Icon } from "lucide-react";
import { EMPTY_FORM } from "@/app/actions/form-state";
import { saveKeyPoints } from "@/app/actions/jobs";
import { keepForm } from "@/components/recruiter/keep-form";
import { KeyPointsField } from "@/components/recruiter/key-points-field";
import { Button } from "@/components/ui/button";

/** Key points on the page of a job. */
export function KeyPointsForm({ jobId, initial }: { jobId: string; initial: string[] }) {
  const [state, action, pending] = useActionState(saveKeyPoints, EMPTY_FORM);
  return (
    <form action={action} onSubmit={keepForm(action)} className="space-y-4">
      <input type="hidden" name="id" value={jobId} />
      <KeyPointsField initial={initial} error={state.fieldErrors?.key_points} />
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" size="sm" disabled={pending}>
          {pending ? <Loader2Icon className="animate-spin" /> : <CheckIcon />}
          Enregistrer
        </Button>
        <p role="status" className="text-sm text-muted-foreground">{!pending && state.message}</p>
        {state.error && <p role="alert" className="text-sm text-destructive">{state.error}</p>}
      </div>
    </form>
  );
}
