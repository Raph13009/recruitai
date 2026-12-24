"use client";

import { unstable_rethrow } from "next/navigation";
import { useActionState, useRef, useState } from "react";
import { ClipboardPasteIcon, FileTextIcon, Loader2Icon, SparklesIcon, UploadIcon } from "lucide-react";
import { EMPTY_FORM, type FormState } from "@/app/actions/form-state";
import { createJobFromBrief } from "@/app/actions/jobs";
import { keepForm } from "@/components/recruiter/keep-form";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { MAX_BRIEF_TEXT, MAX_PDF_BYTES, MIN_BRIEF_TEXT } from "@/lib/job-limits";
import { cn } from "@/lib/utils";

const isPdf = (file: File) => file.type.includes("pdf") || file.name.toLowerCase().endsWith(".pdf");

/** A lost connection must not replace the page, and what was pasted with it. */
async function create(previous: FormState, data: FormData): Promise<FormState> {
  try {
    return await createJobFromBrief(previous, data);
  } catch (err) {
    unstable_rethrow(err); // The redirection to the new job.
    return { error: "La connexion a été interrompue. Vérifiez dans « Postes » si le poste a été créé avant de réessayer." };
  }
}

/** New job from a PDF or a pasted text. Both give the same result. */
export function JobFromBriefForm() {
  const [state, action, pending] = useActionState(create, EMPTY_FORM);
  const [source, setSource] = useState("pdf");
  const [file, setFile] = useState<File | null>(null);
  const [length, setLength] = useState(0);
  const [refused, setRefused] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const choose = (chosen: File | undefined) => {
    const problem = !chosen
      ? null
      : !isPdf(chosen)
        ? "Importez un fichier PDF."
        : chosen.size > MAX_PDF_BYTES
          ? "Ce PDF est trop volumineux : 4 Mo au plus."
          : null;
    setRefused(problem);
    setFile(problem ? null : (chosen ?? null));
    if (problem && fileInput.current) fileInput.current.value = "";
  };
  const drop = (event: React.DragEvent) => {
    event.preventDefault();
    setDragOver(false);
    const dropped = event.dataTransfer.files[0];
    if (pending || !dropped || !fileInput.current) return;
    const transfer = new DataTransfer();
    transfer.items.add(dropped);
    fileInput.current.files = transfer.files;
    choose(dropped);
  };
  const over = (event: React.DragEvent) => {
    event.preventDefault();
    setDragOver(true);
  };

  const ready = source === "pdf" ? Boolean(file) : length >= MIN_BRIEF_TEXT && length <= MAX_BRIEF_TEXT;
  const error = (source === "pdf" && refused) || (!pending && state.error);

  return (
    <form action={action} onSubmit={keepForm(action)} className="space-y-6">
      <input type="hidden" name="source" value={source} />
      <Tabs value={source} onValueChange={setSource} className="gap-4">
        <TabsList aria-label="Source du poste">
          <TabsTrigger value="pdf" disabled={pending} className="px-3">
            <FileTextIcon /> Importer un PDF
          </TabsTrigger>
          <TabsTrigger value="text" disabled={pending} className="px-3">
            <ClipboardPasteIcon /> Coller un texte
          </TabsTrigger>
        </TabsList>

        {/* Both stay mounted: nothing is lost when switching. */}
        <TabsContent value="pdf" forceMount className="data-[state=inactive]:hidden">
          <input
            ref={fileInput}
            id="brief_pdf"
            name="brief_pdf"
            type="file"
            accept="application/pdf,.pdf"
            className="peer sr-only"
            onChange={(event) => choose(event.target.files?.[0])}
          />
          <label
            htmlFor="brief_pdf"
            onDragEnter={over}
            onDragOver={over}
            onDragLeave={() => setDragOver(false)}
            onDrop={drop}
            className={cn(
              "flex min-h-56 cursor-pointer flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed px-6 py-10 text-center transition-colors peer-focus-visible:ring-3 peer-focus-visible:ring-ring/50",
              dragOver
                ? "border-primary bg-accent/60"
                : "border-muted-foreground/25 bg-muted/30 hover:border-primary/50 hover:bg-muted/50",
              pending && "pointer-events-none opacity-60",
            )}
          >
            <span className="grid size-14 place-items-center rounded-2xl bg-background shadow-sm ring-1 ring-foreground/10">
              <UploadIcon className="size-7 text-muted-foreground" />
            </span>
            <span className="space-y-1">
              <span className="block text-base font-medium [overflow-wrap:anywhere]">{file?.name ?? "Glissez un PDF ici"}</span>
              <span className="block text-sm text-muted-foreground">
                {file ? "Cliquez pour changer de fichier" : "ou cliquez pour parcourir · 4 Mo au plus"}
              </span>
            </span>
          </label>
        </TabsContent>

        <TabsContent value="text" forceMount className="data-[state=inactive]:hidden">
          <Field>
            <FieldLabel htmlFor="brief_text">Annonce, fiche de poste ou message de votre client</FieldLabel>
            <Textarea
              id="brief_text"
              name="brief_text"
              rows={12}
              readOnly={pending}
              onChange={(event) => setLength(event.target.value.trim().length)}
              placeholder="Collez le texte tel quel, même incomplet."
              className="max-h-[28rem] min-h-56"
            />
            <FieldDescription>
              {length > MAX_BRIEF_TEXT
                ? `Texte trop long : ${length.toLocaleString("fr-FR")} caractères sur 40 000.`
                : "Seul l’intitulé est indispensable. Ce qui manque reste vide : l’IA ne l’invente pas."}
            </FieldDescription>
          </Field>
        </TabsContent>
      </Tabs>

      {error && (
        <p role="alert" className="rounded-lg bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {error}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Button type="submit" size="lg" disabled={pending || !ready}>
          {pending ? <Loader2Icon className="animate-spin" /> : <SparklesIcon />}
          {pending ? "Création en cours…" : "Créer le poste"}
        </Button>
        <p role="status" className="text-sm text-muted-foreground">
          {pending && "L’IA lit le document et prépare l’entretien. Cela peut prendre une minute, restez sur cette page."}
        </p>
      </div>
    </form>
  );
}
