"use client";

import { startTransition, useActionState, useState } from "react";
import { Loader2Icon } from "lucide-react";
import { createInterviewLink } from "@/app/actions/candidates";
import type { InviteState } from "@/app/actions/sessions";
import { AttemptsField, IdentityFields, ReservedLink } from "@/components/recruiter/invite-candidate";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { DEFAULT_LINK_DAYS } from "@/lib/ats/stages";
import type { CandidateView } from "@/lib/ats/views";
import { formalGreeting, formalName, type Civility } from "@/lib/interview/greeting";

export interface LinkTarget {
  applicationId: string;
  candidate: CandidateView;
}

const NONE: InviteState = {};

/** Asks how to greet the candidate and how long the link lasts, then shows the link. */
export function InterviewLinkDialog({
  target,
  openerId,
  onClose,
}: {
  target: LinkTarget;
  /** Element that gets the focus back. */
  openerId: string;
  onClose: () => void;
}) {
  const { applicationId, candidate } = target;
  const [created, create, pending] = useActionState(async (previous: InviteState, form: FormData) => {
    try {
      return await createInterviewLink(previous, form);
    } catch {
      return { error: "Le serveur n’a pas répondu. Vérifiez votre connexion, puis réessayez." };
    }
  }, NONE);
  // Never guessed from the first name: without a known civility, the recruiter chooses.
  const [typed, setTyped] = useState({
    civility: candidate.civility ?? "",
    first_name: candidate.first_name ?? "",
    last_name: candidate.last_name ?? "",
  });

  return (
    // The creation cannot be stopped: the window stays, to show the link.
    <Dialog open onOpenChange={(open) => !open && !pending && onClose()}>
      <DialogContent
        showCloseButton={!pending}
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg"
        onCloseAutoFocus={() => document.getElementById(openerId)?.focus()}
      >
        <DialogHeader>
          <DialogTitle className="pr-8 leading-snug">
            {created.link ? "Lien d’entretien créé" : "Créer un lien d’entretien IA"}
          </DialogTitle>
          <DialogDescription className="[overflow-wrap:anywhere]">
            {created.link
              ? "Copiez le lien ou envoyez-le par e-mail au candidat."
              : `Pour ${candidate.label}${candidate.email && candidate.email !== candidate.label ? `, ${candidate.email}` : ""}.`}
          </DialogDescription>
        </DialogHeader>

        {created.link ? (
          <>
            <ReservedLink invite={{ email: candidate.email ?? undefined, ...created }} onSent={onClose} />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={onClose}>
                Terminer
              </Button>
            </DialogFooter>
          </>
        ) : (
          <form
            className="grid gap-4"
            // Not `action`: React would empty the form after an error.
            onSubmit={(event) => {
              event.preventDefault();
              const form = new FormData(event.currentTarget);
              startTransition(() => create(form));
            }}
            onChange={(event) => {
              const form = new FormData(event.currentTarget);
              const read = (name: string) => String(form.get(name) ?? "");
              setTyped({ civility: read("civility"), first_name: read("first_name"), last_name: read("last_name") });
            }}
          >
            <input type="hidden" name="applicationId" value={applicationId} />
            <IdentityFields
              id={applicationId}
              values={{
                civility: candidate.civility ?? "",
                first_name: candidate.first_name ?? "",
                last_name: candidate.last_name ?? "",
              }}
            />
            <div className="grid gap-3 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor={`days-${applicationId}`}>Validité du lien (jours)</FieldLabel>
                <Input
                  id={`days-${applicationId}`}
                  name="days"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={90}
                  step={1}
                  required
                  defaultValue={DEFAULT_LINK_DAYS}
                />
              </Field>
              <AttemptsField id={applicationId} />
            </div>
            <Greeting {...typed} />
            {created.error && (
              <p role="alert" className="text-sm text-destructive">
                {created.error}
              </p>
            )}
            <DialogFooter>
              <Button type="button" variant="outline" disabled={pending} onClick={onClose}>
                Annuler
              </Button>
              <Button type="submit" disabled={pending}>
                {pending && <Loader2Icon className="animate-spin" />}
                Créer le lien
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

function Greeting({ civility, first_name, last_name }: { civility: string; first_name: string; last_name: string }) {
  const identity = {
    civility: civility === "madame" || civility === "monsieur" ? (civility as Civility) : null,
    first_name: first_name.trim() || null,
    last_name: last_name.trim() || null,
  };
  const known = civility !== "" && formalName(identity) !== null;
  return (
    <p aria-live="polite" className="rounded-lg bg-muted/60 px-3 py-2 text-sm">
      {known ? (
        <>
          L’intervieweur commencera par <strong className="font-medium">« {formalGreeting(identity)} »</strong>.
        </>
      ) : (
        <span className="text-muted-foreground">
          {civility === "unspecified"
            ? "Sans civilité, indiquez le prénom et le nom."
            : "Indiquez la civilité et le nom pour voir la formule d’accueil."}
        </span>
      )}
    </p>
  );
}
