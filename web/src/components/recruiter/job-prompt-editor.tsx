"use client";

import { useActionState } from "react";
import { CheckIcon, Loader2Icon } from "lucide-react";
import { EMPTY_FORM } from "@/app/actions/form-state";
import { saveJobPrompt } from "@/app/actions/jobs";
import { keepForm } from "@/components/recruiter/keep-form";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import type { PackSectionSnapshot } from "@/lib/prompt-packs/sections";

type Props = {
  jobId: string;
  sections: PackSectionSnapshot[];
};

/** Only the job sections can be changed. The interview rules stay as they are. */
export function JobPromptPanel({ jobId, sections }: Props) {
  const [state, action, pending] = useActionState(saveJobPrompt, EMPTY_FORM);
  const editable = sections.filter((section) => !section.locked);

  return (
    <section className="rounded-xl border bg-card">
      <div className="space-y-1 border-b px-4 py-3">
        <h2 className="text-lg font-medium">Entretien</h2>
        <p className="text-sm text-muted-foreground">
          Objectifs, contexte et scénarios. Les règles de l’entretien ne changent pas.
        </p>
      </div>
      <form action={action} onSubmit={keepForm(action)} className="space-y-4 p-4">
        <input type="hidden" name="id" value={jobId} />
        {editable.map((section) => (
          <Field key={section.key}>
            <FieldLabel htmlFor={`section_${section.key}`}>{section.label}</FieldLabel>
            <FieldDescription>{section.description}</FieldDescription>
            <Textarea
              key={section.body}
              id={`section_${section.key}`}
              name={`section_${section.key}`}
              defaultValue={section.body}
              rows={6}
              placeholder="Rien à ajouter pour ce poste."
            />
          </Field>
        ))}
        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" disabled={pending}>
            {pending ? <Loader2Icon className="animate-spin" /> : state.ok ? <CheckIcon /> : null}
            Enregistrer
          </Button>
          {state.message && <p className="text-sm text-muted-foreground">{state.message}</p>}
          {state.error && <p className="text-sm text-destructive">{state.error}</p>}
        </div>
      </form>
    </section>
  );
}
