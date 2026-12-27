"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect, useRef, useState } from "react";
import { ClipboardPasteIcon, FileTextIcon, Loader2Icon, SparklesIcon, UploadIcon } from "lucide-react";
import { EMPTY_FORM, type FormState } from "@/app/actions/form-state";
import { keepForm } from "@/components/recruiter/keep-form";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { MAX_BRIEF_TEXT, MAX_PDF_BYTES, MIN_BRIEF_TEXT } from "@/lib/job-limits";
import { cn } from "@/lib/utils";

const isPdf = (file: File) => file.type.includes("pdf") || file.name.toLowerCase().endsWith(".pdf");

const INTERRUPTED = "La connexion a été interrompue. Vérifiez dans « Postes » si le poste a été créé avant de réessayer.";

/** Same path as a CV upload: the browser posts the form, and the page follows the reply. */
async function create(data: FormData, go: (href: string) => void): Promise<FormState> {
  try {
    const res = await fetch("/api/recruiter/jobs/brief", { method: "POST", body: data });
    const body = (await res.json().catch(() => null)) as { error?: string; redirect?: string } | null;
    if (res.status === 401) {
      go("/login");
      return {};
    }
    if (body?.redirect) {
      go(body.redirect);
      return {};
    }
    return { error: body?.error || INTERRUPTED };
  } catch {
    return { error: INTERRUPTED };
  }
}

/** New job from a PDF or a pasted text. Both give the same result. */
export function JobFromBriefForm() {
  const router = useRouter();
  const fileInput = useRef<HTMLInputElement>(null);
  const pdf = useRef<File | null>(null);
  const [state, action, pending] = useActionState(
    (_previous: FormState, data: FormData) => {
      if (data.get("source") !== "text") {
        if (!pdf.current) return Promise.resolve({ error: "Choisissez un fichier PDF." });
        data.set("brief_pdf", pdf.current);
      }
      return create(data, (href) => router.push(href));
    },
    EMPTY_FORM,
  );
  const [source, setSource] = useState("pdf");
  const [file, setFile] = useState<File | null>(null);
  const [length, setLength] = useState(0);
  const [refused, setRefused] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);

  useEffect(() => {
    const stop = (event: DragEvent) => {
      if ([...(event.dataTransfer?.items ?? [])].some((item) => item.kind === "file")) event.preventDefault();
    };
    window.addEventListener("dragover", stop);
    window.addEventListener("drop", stop);
    return () => {
      window.removeEventListener("dragover", stop);
      window.removeEventListener("drop", stop);
    };
  }, []);

  const take = (chosen: File | undefined) => {
    const problem = !chosen
      ? "Déposez un fichier PDF."
      : !isPdf(chosen)
        ? "Importez un fichier PDF."
        : chosen.size > MAX_PDF_BYTES
          ? "Ce PDF est trop volumineux : 4 Mo au plus."
          : null;
    pdf.current = problem ? null : (chosen ?? null);
    setRefused(problem);
    setFile(problem ? null : (chosen ?? null));
    if (problem && fileInput.current) fileInput.current.value = "";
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

        <TabsContent value="pdf" forceMount className="data-[state=inactive]:hidden">
          <label
            onDragEnter={(event) => {
              event.preventDefault();
              setDragOver(true);
            }}
            onDragOver={(event) => {
              event.preventDefault();
              event.dataTransfer.dropEffect = "copy";
              setDragOver(true);
            }}
            onDragLeave={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragOver(false);
            }}
            onDrop={(event) => {
              event.preventDefault();
              setDragOver(false);
              if (!pending) take(event.dataTransfer.files[0]);
            }}
            className={cn(
              "flex min-h-56 cursor-pointer flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed px-6 py-10 text-center transition-colors",
              dragOver
                ? "border-primary bg-accent/60"
                : "border-muted-foreground/25 bg-muted/30 hover:border-primary/50 hover:bg-muted/50",
              pending && "pointer-events-none opacity-60",
            )}
          >
            <input
              ref={fileInput}
              id="brief_pdf"
              name="brief_pdf"
              type="file"
              accept="application/pdf,.pdf"
              className="sr-only"
              disabled={pending}
              onChange={(event) => take(event.target.files?.[0])}
            />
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
