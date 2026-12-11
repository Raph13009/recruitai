"use client";

import { useActionState } from "react";
import { Loader2Icon, SparklesIcon } from "lucide-react";
import { EMPTY_FORM } from "@/app/actions/form-state";
import { createJobFromBrief } from "@/app/actions/jobs";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Field, FieldDescription, FieldError, FieldGroup, FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

/** Create a job by pasting a brief and/or uploading a PDF — Gemini fills the full prompt pack. */
export function JobFromBriefForm() {
  const [state, action, pending] = useActionState(createJobFromBrief, EMPTY_FORM);
  const values = state.values ?? { brief_text: "" };
  const briefError = state.fieldErrors?.brief_text;

  return (
    <form action={action} className="space-y-6" encType="multipart/form-data">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Brief client</CardTitle>
          <CardDescription>
            Collez l’annonce ou la fiche (même incomplète), ou importez un PDF. L’IA reprend le
            système de prompts Fideliance (ouverture + 8 thèmes) et l’adapte au poste — sans inventer
            salaire, horaires ou missions absents du brief.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <FieldGroup>
            <Field data-invalid={Boolean(briefError)}>
              <FieldLabel htmlFor="brief_text">Texte du brief</FieldLabel>
              <Textarea
                id="brief_text"
                name="brief_text"
                rows={12}
                defaultValue={values.brief_text}
                placeholder={"Exemple :\nPoste : magasinier H/F à Évry\nCDI, 35 h, 13 € brut/h\nMissions : réception, préparation de commandes…"}
                aria-invalid={Boolean(briefError)}
                disabled={pending}
                className="min-h-48 font-mono text-sm"
              />
              {briefError && <FieldError>{briefError}</FieldError>}
            </Field>

            <Field>
              <FieldLabel htmlFor="brief_pdf">PDF (optionnel)</FieldLabel>
              <Input
                id="brief_pdf"
                name="brief_pdf"
                type="file"
                accept="application/pdf,.pdf"
                disabled={pending}
              />
              <FieldDescription>8 Mo max. Vous pouvez combiner texte + PDF.</FieldDescription>
            </Field>
          </FieldGroup>
        </CardContent>
      </Card>

      {state.error && (
        <p className="rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">
          {state.error}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending} size="lg">
          {pending ? (
            <>
              <Loader2Icon className="animate-spin" /> Génération en cours…
            </>
          ) : (
            <>
              <SparklesIcon /> Créer le poste
            </>
          )}
        </Button>
        {pending && (
          <p className="text-sm text-muted-foreground">
            Remplissage de la fiche et des 8 sections de prompts — cela peut prendre une minute.
          </p>
        )}
      </div>
    </form>
  );
}
