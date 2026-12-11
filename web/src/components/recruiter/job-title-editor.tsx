"use client";

import { useActionState } from "react";
import { CheckIcon, Loader2Icon } from "lucide-react";
import { EMPTY_FORM } from "@/app/actions/form-state";
import { saveJobTitle } from "@/app/actions/jobs";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";

export function JobTitleEditor({ jobId, title }: { jobId: string; title: string }) {
  const [state, action, pending] = useActionState(saveJobTitle, EMPTY_FORM);
  const value = state.values?.job_title ?? title;
  const error = state.fieldErrors?.job_title;

  return (
    <form action={action} className="flex flex-col gap-3 sm:flex-row sm:items-end">
      <input type="hidden" name="id" value={jobId} />
      <Field data-invalid={Boolean(error)} className="min-w-0 flex-1">
        <FieldLabel htmlFor="job_title">Intitulé du poste</FieldLabel>
        <Input
          id="job_title"
          name="job_title"
          defaultValue={value}
          maxLength={120}
          required
          aria-invalid={Boolean(error)}
        />
        {error && <FieldError>{error}</FieldError>}
      </Field>
      <Button type="submit" disabled={pending} className="shrink-0">
        {pending ? <Loader2Icon className="animate-spin" /> : state.ok ? <CheckIcon /> : null}
        Enregistrer
      </Button>
      {state.message && !error && (
        <p className="text-sm text-muted-foreground sm:pb-2">{state.message}</p>
      )}
    </form>
  );
}
