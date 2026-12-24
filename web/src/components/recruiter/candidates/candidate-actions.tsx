"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArchiveIcon, ArchiveRestoreIcon, BriefcaseIcon, Loader2Icon, Trash2Icon } from "lucide-react";
import { toast } from "sonner";
import { attachToJob, eraseCandidate, setArchived } from "@/app/actions/candidates";
import { useAction } from "@/components/recruiter/candidates/use-action";
import {
  AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader,
  AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";

export function ArchiveButton({ candidateId, archived }: { candidateId: string; archived: boolean }) {
  const [run, pending] = useAction();
  const Icon = archived ? ArchiveRestoreIcon : ArchiveIcon;
  return (
    <Button
      type="button"
      variant="outline"
      disabled={pending}
      onClick={() =>
        run(
          () => setArchived(candidateId, !archived),
          () => toast.success(archived ? "Candidat restauré" : "Candidat archivé"),
        )
      }
    >
      {pending ? <Loader2Icon className="animate-spin" /> : <Icon />} {archived ? "Restaurer" : "Archiver"}
    </Button>
  );
}

/** `jobs`: the open jobs that the candidate has not applied to yet. */
export function AttachToJob({ candidateId, jobs }: { candidateId: string; jobs: { id: string; title: string }[] }) {
  const [open, setOpen] = useState(false);
  const [run, pending] = useAction();
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline">
          <BriefcaseIcon /> Rattacher à un poste
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Rattacher à un poste</DialogTitle>
          <DialogDescription>
            {jobs.length
              ? "Le candidat rejoint la colonne « À qualifier » du poste, avec son CV."
              : "Aucun autre poste ouvert. Ouvrez un poste pour y rattacher ce candidat."}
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
                  setOpen(false);
                  toast.success("Candidat rattaché au poste");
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
                Rattacher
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
export function EraseCandidate({ candidateId, label }: { candidateId: string; label: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [run, pending] = useAction();
  const confirmed = typed.trim().toLowerCase() === CONFIRM_WORD;
  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        // The erasure cannot be stopped: the window stays until its result.
        if (pending) return;
        setOpen(next);
        setTyped("");
      }}
    >
      <AlertDialogTrigger asChild>
        <Button type="button" variant="destructive">
          <Trash2Icon /> Effacer
        </Button>
      </AlertDialogTrigger>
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
                setOpen(false);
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
