"use client";

import { useId, useState } from "react";
import Link from "next/link";
import { BanIcon, CalendarClockIcon, FileTextIcon, Loader2Icon } from "lucide-react";
import { toast } from "sonner";
import { changeLinkExpiry, revokeLink } from "@/app/actions/candidates";
import { CopyButton } from "@/components/recruiter/actions";
import { LinkStateBadge } from "@/components/recruiter/candidates/badges";
import { useAction } from "@/components/recruiter/candidates/use-action";
import { sessionStatusLabel } from "@/components/recruiter/status-badge";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import type { LinkView } from "@/lib/ats/views";
import { formatShortDate, parisDay } from "@/lib/format";

/** The links of one application, newest first, with the interview each one led to. */
export function InterviewLinks({ links }: { links: LinkView[] }) {
  if (!links.length) return <p className="text-sm text-muted-foreground">Aucun entretien pour ce poste.</p>;
  const [latest, ...older] = links;
  return (
    <div className="space-y-3 text-sm">
      <LinkDetails link={latest} />
      {older.length > 0 && (
        <details className="rounded-lg border px-3 py-2">
          <summary className="cursor-pointer font-medium">
            {older.length > 1 ? `Les ${older.length} liens précédents` : "Le lien précédent"}
          </summary>
          <ul className="mt-2 divide-y">
            {older.map((link) => (
              <li key={link.sessionId} className="py-3 last:pb-1">
                <LinkDetails link={link} />
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

function LinkDetails({ link }: { link: LinkView }) {
  const started = link.status !== "created";
  const facts = [
    `Créé le ${formatShortDate(link.createdAt)}`,
    link.expiresAt && link.state === "active" && `valable jusqu’au ${formatShortDate(link.expiresAt)}`,
    link.expiresAt && link.state === "expired" && `expiré le ${formatShortDate(link.expiresAt)}`,
    `${link.attemptsUsed}/${link.maxAttempts} tentative${link.maxAttempts > 1 ? "s" : ""}`,
  ].filter(Boolean);
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="font-medium">
          {started
            ? `Entretien ${sessionStatusLabel(link.status, link.endedEarly ? "left" : null).toLowerCase()}`
            : "Entretien pas encore commencé"}
        </span>
        <span className="inline-flex items-center gap-1.5 text-muted-foreground">
          Lien <LinkStateBadge state={link.state} />
        </span>
      </div>
      <p className="text-muted-foreground">{facts.join(" · ")}</p>
      <div className="flex flex-wrap gap-2 empty:hidden">
        {started && (
          <Button asChild variant="outline" size="sm">
            <Link href={`/recruiter/sessions/${link.sessionId}`}>
              <FileTextIcon /> Voir le compte rendu
            </Link>
          </Button>
        )}
        {link.state === "active" && <CopyButton value={link.url} label="Copier le lien" size="sm" />}
        {(link.state === "active" || link.state === "expired") && <ChangeExpiry link={link} />}
        {link.state === "active" && <RevokeLink sessionId={link.sessionId} />}
      </div>
    </div>
  );
}

function ChangeExpiry({ link }: { link: LinkView }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [run, pending] = useAction();
  return (
    <Dialog open={open} onOpenChange={(next) => !pending && setOpen(next)}>
      <DialogTrigger asChild>
        <Button type="button" variant="ghost" size="sm">
          <CalendarClockIcon /> {link.state === "expired" ? "Prolonger" : "Modifier l’expiration"}
        </Button>
      </DialogTrigger>
      <DialogContent showCloseButton={!pending}>
        <DialogHeader>
          <DialogTitle>Date d’expiration du lien</DialogTitle>
          <DialogDescription>Le lien fonctionne jusqu’à la fin de cette journée, heure de Paris.</DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            const day = String(new FormData(event.currentTarget).get("day"));
            run(
              () => changeLinkExpiry(link.sessionId, day),
              () => {
                setOpen(false);
                toast.success("Date d’expiration modifiée");
              },
            );
          }}
        >
          <Field>
            <FieldLabel htmlFor={id}>Dernier jour de validité</FieldLabel>
            <Input
              id={id}
              name="day"
              type="date"
              required
              min={parisDay(new Date())}
              defaultValue={link.state === "active" && link.expiresAt ? parisDay(new Date(link.expiresAt)) : undefined}
            />
          </Field>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={pending} onClick={() => setOpen(false)}>
              Annuler
            </Button>
            <Button type="submit" disabled={pending}>
              {pending && <Loader2Icon className="animate-spin" />}
              Enregistrer
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function RevokeLink({ sessionId }: { sessionId: string }) {
  const [run, pending] = useAction();
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button type="button" variant="ghost" size="sm" disabled={pending} className="text-destructive hover:text-destructive">
          {pending ? <Loader2Icon className="animate-spin" /> : <BanIcon />} Désactiver
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Désactiver ce lien ?</AlertDialogTitle>
          <AlertDialogDescription>
            Le candidat ne pourra plus l’utiliser, même s’il est en plein entretien. Vous pourrez créer un nouveau lien.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Annuler</AlertDialogCancel>
          <AlertDialogAction
            className="bg-destructive text-destructive-foreground hover:bg-destructive/85"
            onClick={() => run(() => revokeLink(sessionId), () => toast.success("Lien désactivé"))}
          >
            Désactiver
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
