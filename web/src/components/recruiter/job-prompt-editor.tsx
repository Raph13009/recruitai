"use client";

import { useActionState, useMemo, useState } from "react";
import { CheckIcon, EyeIcon, Loader2Icon, RotateCcwIcon } from "lucide-react";
import { EMPTY_FORM } from "@/app/actions/form-state";
import { saveJobPrompt } from "@/app/actions/jobs";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import type { PackSectionSnapshot } from "@/lib/prompt-packs/sections";

type Props = {
  jobId: string;
  packId: string;
  openingTemplate: string;
  defaultOpeningTemplate: string;
  sections: PackSectionSnapshot[];
  /** Full assembled preview (server-rendered once). */
  assembledPreview: string;
};

export function JobPromptEditor({
  jobId,
  packId,
  openingTemplate,
  defaultOpeningTemplate,
  sections,
  assembledPreview,
}: Props) {
  const [state, action, pending] = useActionState(saveJobPrompt, EMPTY_FORM);
  const [tab, setTab] = useState<"edit" | "preview">("edit");

  const initial = useMemo(() => {
    const map: Record<string, string> = { opening_template: openingTemplate };
    for (const s of sections) map[`section_${s.key}`] = s.body;
    return map;
  }, [openingTemplate, sections]);

  const values = { ...initial, ...(state.values ?? {}) };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <p className="text-sm text-muted-foreground">
            Pack <span className="font-mono text-foreground">{packId}</span> · 8 sections ordonnées +
            ouverture. Les sections non modifiées restent celles du pack.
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

      {tab === "preview" ? (
        <pre className="max-h-[36rem] overflow-auto rounded-lg border bg-muted/40 p-4 text-xs leading-relaxed whitespace-pre-wrap">
          {assembledPreview}
        </pre>
      ) : (
        <form action={action} className="space-y-4">
          <input type="hidden" name="id" value={jobId} />

          <Field>
            <div className="mb-1.5 flex items-center gap-2">
              <FieldLabel htmlFor="opening_template">Ouverture [0]</FieldLabel>
              {values.opening_template?.trim() !== defaultOpeningTemplate.trim() && (
                <Badge variant="outline">personnalisé</Badge>
              )}
            </div>
            <FieldDescription>
              Phrase dite une seule fois. Utilisez {"{persona}"} pour le prénom de l’intervieweur.
            </FieldDescription>
            <Textarea
              id="opening_template"
              name="opening_template"
              defaultValue={values.opening_template}
              rows={3}
              className="mt-2 font-mono text-sm"
            />
          </Field>

          <Accordion type="multiple" defaultValue={["job_context", "objectives"]} className="rounded-lg border px-3">
            {sections.map((section) => {
              const field = `section_${section.key}`;
              const customized =
                (values[field] ?? "").trim() !== section.defaultBody.trim();
              return (
                <AccordionItem key={section.key} value={section.key}>
                  <AccordionTrigger className="py-3 hover:no-underline">
                    <span className="flex flex-wrap items-center gap-2 text-left">
                      <span className="font-medium">
                        [{section.priority}] {section.label}
                      </span>
                      <span className="font-mono text-xs text-muted-foreground">{section.key}</span>
                      {customized && <Badge variant="outline">personnalisé</Badge>}
                    </span>
                  </AccordionTrigger>
                  <AccordionContent className="pb-4">
                    <p className="mb-2 text-sm text-muted-foreground">{section.description}</p>
                    <Textarea
                      name={field}
                      defaultValue={values[field]}
                      rows={12}
                      className="font-mono text-sm leading-relaxed"
                    />
                  </AccordionContent>
                </AccordionItem>
              );
            })}
          </Accordion>

          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" name="reset_all" value="0" disabled={pending}>
              {pending ? <Loader2Icon className="animate-spin" /> : state.ok ? <CheckIcon /> : null}
              Enregistrer les prompts
            </Button>
            <Button type="submit" name="reset_all" value="1" variant="outline" disabled={pending}>
              <RotateCcwIcon />
              Rétablir le pack
            </Button>
            {state.message && <p className="text-sm text-muted-foreground">{state.message}</p>}
            {state.error && <p className="text-sm text-destructive">{state.error}</p>}
          </div>
        </form>
      )}
    </div>
  );
}
