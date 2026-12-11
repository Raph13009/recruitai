"use client";

import { useActionState, useId, useRef, useState } from "react";
import { Loader2Icon, SparklesIcon, UploadIcon } from "lucide-react";
import { EMPTY_FORM } from "@/app/actions/form-state";
import { createJobFromBriefPdf } from "@/app/actions/jobs";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldError } from "@/components/ui/field";
import { cn } from "@/lib/utils";

/** Nouveau poste bêta : import PDF → brouillon en attente de validation admin. */
export function JobFromBriefForm() {
  const [state, action, pending] = useActionState(createJobFromBriefPdf, EMPTY_FORM);
  const [pdfName, setPdfName] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const fileInputId = useId();
  const pdfError = state.fieldErrors?.brief_pdf;

  return (
    <form action={action} className="space-y-6" encType="multipart/form-data">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Importer un PDF</CardTitle>
          <CardDescription>
            Fiche de poste ou annonce. Gemini prépare la fiche et les prompts d’entretien. Le poste
            est créé en <strong>brouillon</strong> (bêta) et reste fermé aux candidats jusqu’à
            validation par l’équipe Siveva.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Field data-invalid={Boolean(pdfError)}>
            <input
              ref={fileRef}
              id={fileInputId}
              name="brief_pdf"
              type="file"
              accept="application/pdf,.pdf"
              className="sr-only"
              disabled={pending}
              onChange={(e) => setPdfName(e.target.files?.[0]?.name ?? null)}
            />
            <label
              htmlFor={fileInputId}
              onDragEnter={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={(e) => {
                e.preventDefault();
                setDragOver(false);
              }}
              onDrop={(e) => {
                e.preventDefault();
                setDragOver(false);
                if (pending) return;
                const f = e.dataTransfer.files?.[0];
                if (!f || (!f.type.includes("pdf") && !f.name.toLowerCase().endsWith(".pdf"))) {
                  return;
                }
                const dt = new DataTransfer();
                dt.items.add(f);
                if (fileRef.current) {
                  fileRef.current.files = dt.files;
                  setPdfName(f.name);
                }
              }}
              className={cn(
                "flex min-h-56 cursor-pointer flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed px-6 py-10 text-center transition-colors",
                dragOver
                  ? "border-primary bg-accent/60"
                  : "border-muted-foreground/25 bg-muted/30 hover:border-primary/50 hover:bg-muted/50",
                pending && "pointer-events-none opacity-60",
                pdfError && "border-destructive/50",
              )}
            >
              <span className="grid size-14 place-items-center rounded-2xl bg-background shadow-sm ring-1 ring-foreground/10">
                <UploadIcon className="size-7 text-muted-foreground" />
              </span>
              <span className="space-y-1">
                <span className="block text-base font-medium">
                  {pdfName ? pdfName : "Glissez un PDF ici"}
                </span>
                <span className="block text-sm text-muted-foreground">
                  {pdfName
                    ? "Cliquez pour changer de fichier · 8 Mo max"
                    : "ou cliquez pour parcourir · PDF · 8 Mo max"}
                </span>
              </span>
            </label>
            {pdfError && <FieldError>{pdfError}</FieldError>}
          </Field>
        </CardContent>
      </Card>

      {state.error && (
        <p className="rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">
          {state.error}
        </p>
      )}

      <Button type="submit" size="lg" disabled={pending || !pdfName}>
        {pending ? (
          <>
            <Loader2Icon className="animate-spin" /> Génération en cours…
          </>
        ) : (
          <>
            <SparklesIcon /> Créer le brouillon
          </>
        )}
      </Button>
    </form>
  );
}
