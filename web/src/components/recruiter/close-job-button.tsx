"use client";

import { LockIcon } from "lucide-react";
import { changeJobStatus } from "@/app/actions/jobs";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";

const DESTRUCTIVE = "bg-destructive text-destructive-foreground hover:bg-destructive/85";

export const closingWarning = (videos: number) =>
  videos > 1
    ? `Attention, fermer ce poste supprimera définitivement les ${videos} vidéos associées.`
    : "Attention, fermer ce poste supprimera définitivement la vidéo associée.";

/** Closes a job. Asks first when that deletes videos. */
export function CloseJobButton({ jobId, videos }: { jobId: string; videos: number }) {
  const fields = (
    <>
      <input type="hidden" name="id" value={jobId} />
      <input type="hidden" name="status" value="closed" />
    </>
  );
  if (!videos) {
    return (
      <form action={changeJobStatus}>
        {fields}
        <Button type="submit" variant="outline">
          <LockIcon /> Fermer le poste
        </Button>
      </form>
    );
  }
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button type="button" variant="outline">
          <LockIcon /> Fermer le poste
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <ClosingWarning videos={videos} />
        <AlertDialogFooter>
          <AlertDialogCancel>Annuler</AlertDialogCancel>
          <form action={changeJobStatus}>
            {fields}
            <AlertDialogAction type="submit" className={`w-full ${DESTRUCTIVE}`}>
              Fermer le poste
            </AlertDialogAction>
          </form>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/** The same question, for a form that closes the job when it is saved. */
export function CloseJobDialog({
  videos,
  open,
  onOpenChange,
  onConfirm,
}: {
  videos: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
}) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <ClosingWarning videos={videos} />
        <AlertDialogFooter>
          <AlertDialogCancel>Annuler</AlertDialogCancel>
          <AlertDialogAction onClick={onConfirm} className={DESTRUCTIVE}>
            Fermer le poste
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function ClosingWarning({ videos }: { videos: number }) {
  return (
    <AlertDialogHeader>
      <AlertDialogTitle>Fermer le poste ?</AlertDialogTitle>
      <AlertDialogDescription>{closingWarning(videos)}</AlertDialogDescription>
    </AlertDialogHeader>
  );
}
