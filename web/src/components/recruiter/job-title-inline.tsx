"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { CheckIcon, Loader2Icon, PencilIcon, XIcon } from "lucide-react";
import { EMPTY_FORM, type FormState } from "@/app/actions/form-state";
import { saveJobTitle } from "@/app/actions/jobs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/** Title in the page header: pencil → edit → save / cancel. */
export function JobTitleInline({ jobId, title }: { jobId: string; title: string }) {
  const [editing, setEditing] = useState(false);
  const [state, action, pending] = useActionState(async (previous: FormState, formData: FormData) => {
    const next = await saveJobTitle(previous, formData);
    if (next.ok) setEditing(false);
    return next;
  }, EMPTY_FORM);
  const inputRef = useRef<HTMLInputElement>(null);
  const display = state.values?.job_title ?? title;

  useEffect(() => {
    if (editing) inputRef.current?.focus();
  }, [editing]);

  if (!editing) {
    return (
      <span className="inline-flex max-w-full items-center gap-2">
        <span className="[overflow-wrap:anywhere]">{display}</span>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          className="shrink-0 text-muted-foreground"
          onClick={() => setEditing(true)}
          aria-label="Modifier l’intitulé"
        >
          <PencilIcon />
        </Button>
      </span>
    );
  }

  return (
    <form action={action} className="flex max-w-full flex-wrap items-center gap-2">
      <input type="hidden" name="id" value={jobId} />
      <Input
        ref={inputRef}
        name="job_title"
        defaultValue={display}
        maxLength={120}
        required
        aria-invalid={Boolean(state.fieldErrors?.job_title)}
        className="h-10 max-w-md text-xl font-semibold sm:text-2xl"
      />
      <Button type="submit" size="sm" disabled={pending}>
        {pending ? <Loader2Icon className="animate-spin" /> : <CheckIcon />}
        Enregistrer
      </Button>
      <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={() => setEditing(false)}>
        <XIcon />
      </Button>
      {state.fieldErrors?.job_title && (
        <p className="basis-full text-sm text-destructive">{state.fieldErrors.job_title}</p>
      )}
    </form>
  );
}
