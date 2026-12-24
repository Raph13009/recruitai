"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CheckIcon, CircleAlertIcon, ClockIcon, FileUpIcon, Loader2Icon, RotateCcwIcon, UploadIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Progress } from "@/components/ui/progress";
import { STAYS } from "@/components/recruiter/candidates/use-action";
import { ImportQueue, isFinished, type ImportItem } from "@/lib/client/import-queue";
import { cn } from "@/lib/utils";

const isError = (item: ImportItem) => item.status === "failed" || item.status === "refused";
const isBusy = (items: ImportItem[]) => !items.every(isFinished);
const plural = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;

const LEAVING =
  "L’import des CV n’est pas terminé. Il continuera tant que cet onglet reste ouvert, mais vous n’en verrez plus le résultat ici. Quitter cette page ?";

/** Asks before closing the tab. Lives outside React: the import goes on when another page of the app is open. */
function holdTab(queue: ImportQueue, onEnd: () => void) {
  const ask = (event: BeforeUnloadEvent) => event.preventDefault();
  const check = () => {
    if (isBusy(queue.getItems())) return;
    window.removeEventListener("beforeunload", ask);
    stop();
    onEnd();
  };
  window.addEventListener("beforeunload", ask);
  const stop = queue.subscribe(check);
}

/** « Importer des CV »: PDF files dropped or chosen, sent a few at a time, with the result of each one.
 * `blockedBy`: id of the text that says why nobody can be added. */
export function ImportCvs({ jobId, blockedBy }: { jobId?: string; blockedBy?: string }) {
  const router = useRouter();
  const [queue] = useState(() => new ImportQueue(jobId));
  const items = useSyncExternalStore(queue.subscribe, queue.getItems, queue.getItems);
  const [open, setOpen] = useState(false);
  const [over, setOver] = useState(false);
  const visible = useRef(false);
  const input = useRef<HTMLInputElement>(null);
  const busy = isBusy(items);
  const done = items.filter(isFinished).length;

  function show(next: boolean) {
    setOpen(next);
    // A finished import that was seen is over. The files still being sent stay.
    if (!next && !busy) queue.clear();
  }

  function started(wasBusy: boolean) {
    if (wasBusy || !isBusy(queue.getItems())) return;
    holdTab(queue, () => {
      router.refresh();
      if (visible.current) return;
      const errors = queue.getItems().filter(isError);
      if (errors.length) {
        const names = errors.slice(0, 3).map((item) => item.name).join(", ");
        const others = errors.length > 3 ? ` et ${plural(errors.length - 3, "autre", "autres")}` : "";
        toast.error(`Import terminé, ${errors.length} CV en échec : ${names}${others}.`, STAYS);
      } else toast.success("Import des CV terminé");
    });
  }

  async function add(files: FileList | null) {
    if (!files?.length) return;
    // The browser empties the list when the field is reset.
    const chosen = [...files];
    const wasBusy = isBusy(queue.getItems());
    await queue.add(chosen);
    started(wasBusy);
  }

  function retry(id?: number) {
    const wasBusy = isBusy(queue.getItems());
    queue.retry(id);
    started(wasBusy);
  }

  // Also false once the page is left, even with the Back button: the end is then announced by a message.
  useEffect(() => {
    visible.current = open;
    return () => {
      visible.current = false;
    };
  }, [open]);

  useEffect(() => {
    if (!busy) return;
    const ask = (event: MouseEvent) => {
      const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (!link || link.getAttribute("target") === "_blank" || event.metaKey || event.ctrlKey) return;
      if (window.confirm(LEAVING)) return;
      event.preventDefault();
      event.stopPropagation();
    };
    document.addEventListener("click", ask, true);
    return () => document.removeEventListener("click", ask, true);
  }, [busy]);

  useEffect(() => {
    if (!open) return;
    // A file dropped beside the zone would replace the app with the PDF.
    const ignore = (event: DragEvent) => event.preventDefault();
    window.addEventListener("dragover", ignore);
    window.addEventListener("drop", ignore);
    return () => {
      window.removeEventListener("dragover", ignore);
      window.removeEventListener("drop", ignore);
    };
  }, [open]);

  return (
    <>
      <Button
        type="button"
        // The results of the last import stay readable.
        disabled={Boolean(blockedBy) && !items.length}
        aria-describedby={blockedBy}
        onClick={() => show(true)}
      >
        {busy ? <Loader2Icon className="animate-spin" /> : <UploadIcon />}
        {busy ? `Import en cours, ${done} sur ${items.length}` : "Importer des CV"}
      </Button>
      <Dialog open={open} onOpenChange={show}>
        <DialogContent className="flex max-h-[calc(100dvh-2rem)] flex-col sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Importer des CV</DialogTitle>
            <DialogDescription>
              {jobId
                ? "Chaque CV crée un candidat pour ce poste, ou complète la fiche qui a la même adresse e-mail."
                : "Chaque CV crée une candidature spontanée, ou complète la fiche qui a la même adresse e-mail."}
            </DialogDescription>
          </DialogHeader>

          <div
            onDragOver={(event) => {
              event.preventDefault();
              setOver(true);
            }}
            onDragLeave={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(false);
            }}
            onDrop={(event) => {
              event.preventDefault();
              setOver(false);
              void add(event.dataTransfer.files);
            }}
            className={cn(
              "flex flex-col items-center gap-2 rounded-xl border-2 border-dashed border-input bg-card px-4 text-center transition-colors",
              items.length ? "py-4" : "py-9",
              over && "border-primary bg-accent",
            )}
          >
            <FileUpIcon className="size-6 text-muted-foreground" />
            <p className="font-medium">
              <span className="pointer-coarse:hidden">Déposez les CV ici, ou </span>
              <button
                type="button"
                onClick={() => input.current?.click()}
                className="inline-block rounded text-primary underline underline-offset-4 outline-none hover:no-underline focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:min-h-11 pointer-coarse:first-letter:uppercase"
              >
                choisissez des fichiers
              </button>
            </p>
            <p className="text-muted-foreground">PDF uniquement, 4 Mo au maximum par fichier.</p>
            <input
              ref={input}
              type="file"
              multiple
              accept="application/pdf,.pdf"
              aria-label="Fichiers PDF des CV"
              className="sr-only"
              tabIndex={-1}
              onChange={(event) => {
                void add(event.target.files);
                event.target.value = "";
              }}
            />
          </div>

          {items.length > 0 && <Results items={items} busy={busy} done={done} onRetry={retry} />}

          <DialogFooter className="items-center">
            {busy && <p className="text-muted-foreground sm:mr-auto">Vous pouvez fermer cette fenêtre, l’import continue.</p>}
            <Button type="button" variant="outline" onClick={() => show(false)}>
              Fermer
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function Results({
  items,
  busy,
  done,
  onRetry,
}: {
  items: ImportItem[];
  busy: boolean;
  done: number;
  onRetry: (id?: number) => void;
}) {
  const errors = items.filter(isError);
  const others = items.filter((item) => !isError(item));
  const failed = errors.filter((item) => item.status === "failed").length;
  const imported = done - errors.length;
  return (
    <div className="flex min-h-0 flex-col gap-3">
      <div className="space-y-1.5">
        <p role="status" className="font-medium">
          {busy
            ? `${done} CV sur ${items.length} traité${done > 1 ? "s" : ""}`
            : [
                imported > 0 && plural(imported, "CV importé", "CV importés"),
                errors.length > 0 && `${errors.length} en échec`,
              ]
                .filter(Boolean)
                .join(", ")}
        </p>
        {busy && <Progress value={(done / items.length) * 100} aria-label="Progression de l’import" />}
      </div>
      <div className="min-h-0 space-y-4 overflow-y-auto">
        {errors.length > 0 && (
          <section aria-label="CV en échec" className="rounded-lg bg-destructive/8 px-3 py-2">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-medium text-destructive">CV en échec</h3>
              {failed > 1 && (
                <Button type="button" variant="outline" size="sm" onClick={() => onRetry()}>
                  <RotateCcwIcon /> Tout réessayer
                </Button>
              )}
            </div>
            <ul className="divide-y divide-destructive/15">
              {errors.map((item) => (
                <li key={item.id} className="flex items-center gap-3 py-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{item.name}</p>
                    <p>{item.message}</p>
                  </div>
                  {item.status === "failed" && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      aria-label={`Réessayer ${item.name}`}
                      onClick={() => onRetry(item.id)}
                    >
                      <RotateCcwIcon /> Réessayer
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}
        {others.length > 0 && (
          <ul className="divide-y">
            {others.map((item) => (
              <li key={item.id} className="flex items-start gap-3 py-2">
                <ItemIcon status={item.status} />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">
                    {item.candidateId ? (
                      <Link
                        href={`/recruiter/candidates/${item.candidateId}`}
                        target="_blank"
                        className="hover:underline"
                      >
                        {item.label ?? item.name}
                      </Link>
                    ) : (
                      item.name
                    )}
                  </p>
                  {item.label && <p className="truncate text-xs text-muted-foreground">{item.name}</p>}
                  <p className="text-muted-foreground">
                    {item.message ?? (item.status === "sending" ? "Lecture du CV…" : "En attente")}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function ItemIcon({ status }: { status: ImportItem["status"] }) {
  const className = "mt-0.5 size-4 shrink-0";
  if (status === "sending") return <Loader2Icon className={cn(className, "animate-spin text-primary")} />;
  if (status === "waiting") return <ClockIcon className={cn(className, "text-muted-foreground")} />;
  if (status === "incomplete") return <CircleAlertIcon className={cn(className, "text-warning")} />;
  return <CheckIcon className={cn(className, "text-success")} />;
}
