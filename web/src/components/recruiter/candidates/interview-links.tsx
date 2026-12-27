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
import type { InterviewPreview, LinkView } from "@/lib/ats/views";
import { LEVEL_LABELS, type CriterionLevel } from "@/lib/interview/criteria";
import { cn } from "@/lib/utils";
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
            {older.length > 1 ? `${older.length} entretiens précédents` : "Entretien précédent"}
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
  const open = link.state === "active" || link.state === "expired";
  // A used link adds nothing once the interview is over. Expired and disabled still need to be seen.
  const linkNote = link.state === "expired" || link.state === "revoked";
  const status = started
    ? sessionStatusLabel(link.status, link.endedEarly ? "left" : null)
    : "Pas encore commencé";
  const showStatus = !link.preview || (link.preview.state === "ready" && link.endedEarly);
  const meta = [
    !started && link.state === "active" && link.expiresAt && `Jusqu’au ${formatShortDate(link.expiresAt)}`,
    link.state === "expired" && link.expiresAt && `Expiré le ${formatShortDate(link.expiresAt)}`,
    link.maxAttempts > 1 && `${link.attemptsUsed}/${link.maxAttempts} tentatives`,
  ].filter(Boolean);

  return (
    <div className="space-y-3">
      {link.preview && <InterviewRecap preview={link.preview} />}
      {(showStatus || linkNote || meta.length > 0) && (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {showStatus && <span className="font-medium">{status}</span>}
          {linkNote && <LinkStateBadge state={link.state} />}
          {meta.length > 0 && <span className="text-muted-foreground">{meta.join(" · ")}</span>}
        </div>
      )}
      <div className="flex flex-wrap gap-2 empty:hidden">
        {started && (
          <Button asChild variant="outline" size="sm">
            <Link href={`/recruiter/sessions/${link.sessionId}`}>
              <FileTextIcon /> Voir le compte rendu
            </Link>
          </Button>
        )}
        {link.state === "active" && <CopyButton value={link.url} label="Copier le lien" size="sm" />}
        {open && <ChangeExpiry link={link} />}
        {link.state === "active" && <RevokeLink sessionId={link.sessionId} />}
      </div>
    </div>
  );
}

const LEVEL_STYLES: Record<CriterionLevel, string> = {
  solid: "bg-success/10 text-success",
  satisfactory: "bg-accent text-accent-foreground",
  to_explore: "bg-warning/15 text-warning",
  not_covered: "bg-muted text-muted-foreground",
};

/** A short reading of the interview: what was said, and the level of each criterion. */
function InterviewRecap({ preview }: { preview: InterviewPreview }) {
  if (preview.state !== "ready") {
    return (
      <div className="space-y-2">
        {preview.state === "incomplete" && (
          <span className="inline-flex rounded-full bg-warning/15 px-2.5 py-1 text-xs font-medium text-warning">Incomplet</span>
        )}
        <p>{preview.text}</p>
        {preview.facts.length > 0 && (
          <ul className="flex flex-wrap gap-1.5">
            {preview.facts.map((fact) => (
              <li key={fact} className="rounded-full bg-muted px-2.5 py-1 text-xs font-medium">
                {fact}
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  }
  return (
    <div className="space-y-2">
      {preview.text && <p>{preview.text}</p>}
      {preview.criteria.length > 0 && <CriterionChips criteria={preview.criteria} />}
      {preview.checks.length > 0 && (
        <ul className="flex flex-wrap gap-1.5">
          {preview.checks.map((check) => (
            <li key={check} className="rounded-full bg-warning/10 px-2.5 py-1 text-xs font-medium [overflow-wrap:anywhere]">
              {check}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** One chip when every criterion has the same level. Otherwise, one chip per criterion. */
function CriterionChips({ criteria }: { criteria: { label: string; level: CriterionLevel }[] }) {
  const levels = new Set(criteria.map((criterion) => criterion.level));
  if (levels.size === 1) {
    const level = criteria[0].level;
    return (
      <span className={cn("inline-flex rounded-full px-2.5 py-1 text-xs font-medium", LEVEL_STYLES[level])}>
        {LEVEL_LABELS[level]}
      </span>
    );
  }
  return (
    <ul className="flex flex-wrap gap-1.5">
      {criteria.map((criterion) => (
        <li
          key={criterion.label}
          className={cn("rounded-full px-2.5 py-1 text-xs font-medium", LEVEL_STYLES[criterion.level])}
        >
          {criterion.label} · {LEVEL_LABELS[criterion.level]}
        </li>
      ))}
    </ul>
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
