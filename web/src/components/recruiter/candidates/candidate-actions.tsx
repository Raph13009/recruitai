"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArchiveIcon, ArchiveRestoreIcon, BriefcaseIcon, EllipsisIcon, Loader2Icon, Trash2Icon } from "lucide-react";
import { toast } from "sonner";
import { attachToJob, eraseCandidate, setArchived } from "@/app/actions/candidates";
import { useAction } from "@/components/recruiter/candidates/use-action";
import {
  AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";

/** Secondary actions of the candidate record. The invitation stays on the application. */
export function CandidateActionsMenu({
  candidateId,
  label,
  archived,
  jobs,
  canErase,
}: {
  candidateId: string;
  label: string;
  archived: boolean;
  jobs: { id: string; title: string }[];
  canErase: boolean;
}) {
  const [attachOpen, setAttachOpen] = useState(false);
  const [eraseOpen, setEraseOpen] = useState(false);
  const [run, pending] = useAction();
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button type="button" variant="outline" size="icon" aria-label="Actions du candidat">
            <EllipsisIcon />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          {!archived && (
            <DropdownMenuItem onSelect={() => setAttachOpen(true)}>
              <BriefcaseIcon /> Ajouter à un autre poste
            </DropdownMenuItem>
          )}
          <DropdownMenuItem
            disabled={pending}
            onSelect={() =>
              run(
                () => setArchived(candidateId, !archived),
                () => toast.success(archived ? "Candidat restauré" : "Candidat archivé"),
              )
            }
          >
            {archived ? <ArchiveRestoreIcon /> : <ArchiveIcon />}
            {archived ? "Restaurer" : "Archiver"}
          </DropdownMenuItem>
          {canErase && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" onSelect={() => setEraseOpen(true)}>
                <Trash2Icon /> Effacer
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      {!archived && (
        <AttachDialog candidateId={candidateId} jobs={jobs} open={attachOpen} onOpenChange={setAttachOpen} />
      )}
      {canErase && (
        <EraseDialog candidateId={candidateId} label={label} open={eraseOpen} onOpenChange={setEraseOpen} />
      )}
    </>
  );
}

/** `jobs`: the open jobs that the candidate has not applied to yet. */
function AttachDialog({
  candidateId,
  jobs,
  open,
  onOpenChange,
}: {
  candidateId: string;
  jobs: { id: string; title: string }[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [run, pending] = useAction();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Ajouter à un autre poste</DialogTitle>
          <DialogDescription>
            {jobs.length
              ? "Le candidat rejoint la colonne « À qualifier » du poste, avec son CV."
              : "Aucun autre poste ouvert. Ouvrez un poste pour y ajouter ce candidat."}
          </DialogDescription>
        </DialogHeader>
        {jobs.length > 0 && (
          <form
            className="grid gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              const jobId = String(new FormData(event.currentTarget).get("jobId"));
              run(
                () => attachToJob(candidateId, jobId),
                () => {
                  onOpenChange(false);
                  toast.success("Candidat ajouté au poste");
                },
              );
            }}
          >
            <Field>
              <FieldLabel htmlFor="rattacher-poste">Poste ouvert</FieldLabel>
              <NativeSelect id="rattacher-poste" name="jobId" className="w-full">
                {jobs.map((job) => (
                  <NativeSelectOption key={job.id} value={job.id}>
                    {job.title}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </Field>
            <DialogFooter>
              <Button type="submit" disabled={pending}>
                {pending && <Loader2Icon className="animate-spin" />}
                Ajouter
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

const CONFIRM_WORD = "effacer";

/** Erases the person. The recruiter types a word: there is no undo. */
function EraseDialog({
  candidateId,
  label,
  open,
  onOpenChange,
}: {
  candidateId: string;
  label: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const [typed, setTyped] = useState("");
  const [run, pending] = useAction();
  const confirmed = typed.trim().toLowerCase() === CONFIRM_WORD;
  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        // The erasure cannot be stopped: the window stays until its result.
        if (pending) return;
        onOpenChange(next);
        setTyped("");
      }}
    >
      <AlertDialogContent className="data-[size=default]:max-w-[calc(100%-2rem)] data-[size=default]:sm:max-w-md">
        <AlertDialogHeader>
          <AlertDialogTitle className="[overflow-wrap:anywhere]">Effacer définitivement {label} ?</AlertDialogTitle>
          <AlertDialogDescription>
            Rien ne pourra être récupéré, et les liens d’entretien ne fonctionneront plus. Seront supprimés, pour tous
            les postes :
          </AlertDialogDescription>
        </AlertDialogHeader>
        <ul className="list-disc space-y-1 pl-5 text-sm marker:text-muted-foreground">
          <li>la fiche et les coordonnées</li>
          <li>les CV et leur matching</li>
          <li>les candidatures</li>
          <li>les entretiens, leurs transcriptions et leurs comptes rendus</li>
          <li>les vidéos</li>
        </ul>
        <form
          className="grid gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (!confirmed) return;
            run(
              () => eraseCandidate(candidateId),
              () => {
                onOpenChange(false);
                toast.success("Candidat effacé");
                router.replace("/recruiter/candidates");
              },
            );
          }}
        >
          <Field>
            <FieldLabel htmlFor="effacer-mot">Tapez « {CONFIRM_WORD} » pour confirmer</FieldLabel>
            <Input
              id="effacer-mot"
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
            />
          </Field>
          <AlertDialogFooter>
            <AlertDialogCancel type="button" disabled={pending}>Annuler</AlertDialogCancel>
            <Button
              type="submit"
              disabled={!confirmed || pending}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/85"
            >
              {pending && <Loader2Icon className="animate-spin" />}
              Effacer définitivement
            </Button>
          </AlertDialogFooter>
        </form>
      </AlertDialogContent>
    </AlertDialog>
  );
}
