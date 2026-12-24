"use client";

import { useActionState, useState } from "react";
import { CheckIcon, ChevronDownIcon, EyeIcon, Loader2Icon, LockIcon, RotateCcwIcon } from "lucide-react";
import { EMPTY_FORM } from "@/app/actions/form-state";
import { saveJobPrompt } from "@/app/actions/jobs";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { keepForm } from "@/components/recruiter/keep-form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import { markdownToPlainText } from "@/lib/prompt-packs/plain-text";
import type { PackSectionSnapshot } from "@/lib/prompt-packs/sections";

type Props = {
  jobId: string;
  openingTemplate: string;
  defaultOpeningTemplate: string;
  sections: PackSectionSnapshot[];
  /** Full assembled preview (server-rendered once). */
  assembledPreview: string;
};

/** The interviewer's instructions, folded: most recruiters never need them. The base rules are read-only. */
export function JobPromptPanel(props: Props) {
  return (
    <Collapsible className="rounded-xl border">
      <CollapsibleTrigger className="group flex w-full items-center justify-between gap-3 rounded-xl px-4 py-3 text-left text-sm text-muted-foreground hover:text-foreground">
        Voir les instructions de l’intervieweur
        <ChevronDownIcon className="size-4 transition-transform group-data-[state=open]:rotate-180" />
      </CollapsibleTrigger>
      <CollapsibleContent className="border-t p-4">
        <JobPromptEditor {...props} />
      </CollapsibleContent>
    </Collapsible>
  );
}

function JobPromptEditor({
  jobId,
  openingTemplate,
  defaultOpeningTemplate,
  sections,
  assembledPreview,
}: Props) {
  const [state, action, pending] = useActionState(saveJobPrompt, EMPTY_FORM);
  const [tab, setTab] = useState<"edit" | "preview">("edit");

  const customRules = openingTemplate !== defaultOpeningTemplate || sections.some((s) => s.locked && s.customized);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <p className="text-sm text-muted-foreground">
            Les règles de l’entretien sont communes à tous les postes et ne se modifient pas. Vous pouvez
            compléter ce qui concerne ce poste.
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            type="button"
            variant={tab === "edit" ? "default" : "outline"}
            size="sm"
            onClick={() => setTab("edit")}
          >
            Éditer
          </Button>
          <Button
            type="button"
            variant={tab === "preview" ? "default" : "outline"}
            size="sm"
            onClick={() => setTab("preview")}
          >
            <EyeIcon /> Aperçu assemblé
          </Button>
        </div>
      </div>

      {tab === "preview" && (
        <pre className="max-h-[36rem] overflow-auto rounded-lg border bg-muted/40 p-4 text-xs leading-relaxed whitespace-pre-wrap">
          {assembledPreview}
        </pre>
      )}
      {/* Hidden, not removed: what is being typed stays. A reset is the only thing that empties it. */}
      <form
        key={state.ok && !state.values ? "reset" : "edit"}
        action={action}
        onSubmit={keepForm(action)}
        hidden={tab === "preview"}
        className="space-y-4"
      >
        <input type="hidden" name="id" value={jobId} />

        <Field>
          <div className="mb-1.5 flex items-center gap-2">
            <FieldLabel htmlFor="opening_template">Ouverture</FieldLabel>
            {openingTemplate !== defaultOpeningTemplate && (
              <Badge variant="outline">personnalisé</Badge>
            )}
          </div>
          <FieldDescription>
            Phrase dite une seule fois, après « Bonjour Monsieur Dupont ». Gardez {"{persona}"}, le prénom de
            l’intervieweur, et l’annonce qu’il est une intelligence artificielle.
          </FieldDescription>
          <Textarea
            key={openingTemplate}
            id="opening_template"
            name="opening_template"
            defaultValue={openingTemplate}
            maxLength={600}
            rows={3}
            className="mt-2 font-mono text-sm"
          />
        </Field>

        <Accordion type="multiple" className="rounded-lg border px-3">
          {sections.map((section) => {
            const field = `section_${section.key}`;
            const customized = section.customized;
            return (
              <AccordionItem key={section.key} value={section.key}>
                <AccordionTrigger className="py-3 hover:no-underline">
                  <span className="flex flex-wrap items-center gap-2 text-left">
                    <span className="font-medium">{section.label}</span>
                    {section.locked && <LockIcon aria-label="Lecture seule" className="size-3.5 text-muted-foreground" />}
                    {customized && <Badge variant="outline">personnalisé</Badge>}
                  </span>
                </AccordionTrigger>
                <AccordionContent forceMount className="h-auto pb-4 in-data-[state=closed]:hidden">
                  <p className="mb-2 text-sm text-muted-foreground">{section.description}</p>
                  {section.locked ? (
                    <div className="max-h-96 overflow-y-auto rounded-lg bg-muted/40 p-3 text-sm leading-relaxed whitespace-pre-wrap text-muted-foreground">
                      {markdownToPlainText(section.body)}
                    </div>
                  ) : (
                    <Textarea
                      key={section.body}
                      name={field}
                      aria-label={section.label}
                      defaultValue={section.body}
                      rows={8}
                      placeholder="Rien à ajouter pour ce poste."
                      className="font-mono text-sm leading-relaxed"
                    />
                  )}
                </AccordionContent>
              </AccordionItem>
            );
          })}
        </Accordion>

        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" name="reset_all" value="0" disabled={pending}>
            {pending ? <Loader2Icon className="animate-spin" /> : state.ok ? <CheckIcon /> : null}
            Enregistrer les instructions
          </Button>
          {customRules && (
            <Button type="submit" name="reset_all" value="1" variant="outline" disabled={pending}>
              <RotateCcwIcon />
              Rétablir les règles d’origine
            </Button>
          )}
          {state.message && <p className="text-sm text-muted-foreground">{state.message}</p>}
          {state.error && <p className="text-sm text-destructive">{state.error}</p>}
        </div>
      </form>
    </div>
  );
}
