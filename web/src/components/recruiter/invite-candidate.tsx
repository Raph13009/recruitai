"use client";

import { useActionState, useState } from "react";
import { ExternalLinkIcon, Loader2Icon, MailIcon, XIcon } from "lucide-react";
import { toast } from "sonner";
import { reserveInvite, sendReservedInvite, type InviteState } from "@/app/actions/sessions";
import { CopyButton } from "@/components/recruiter/actions";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";

const EMPTY: InviteState = {};

/** Creates a candidate link, then lets you e-mail it or copy it. */
export function InviteCandidate({ jobId }: { jobId: string; jobTitle: string; agency: string }) {
  // Remount clears the reserved-link panel so another candidate can be added.
  const [formKey, setFormKey] = useState(0);
  return <InviteForm key={`${jobId}-${formKey}`} jobId={jobId} onDone={() => setFormKey((n) => n + 1)} />;
}

function InviteForm({ jobId, onDone }: { jobId: string; onDone: () => void }) {
  const [reserved, reserveAction, reserving] = useActionState(reserveInvite, EMPTY);
  const typed = reserved.values ?? {};

  return (
    <div className="space-y-4">
      <form action={reserveAction} className="space-y-3">
        <input type="hidden" name="jobId" value={jobId} />
        <IdentityFields id={jobId} values={typed} />
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <Field className="min-w-0 flex-1">
            <FieldLabel htmlFor={`email-${jobId}`}>E-mail</FieldLabel>
            <Input
              id={`email-${jobId}`}
              name="email"
              type="email"
              required
              maxLength={254}
              placeholder="candidat@exemple.fr"
              defaultValue={typed.email}
              autoComplete="off"
            />
          </Field>
          <AttemptsField id={jobId} defaultValue={typed.max_attempts} className="w-full sm:w-28" />
          <Button type="submit" disabled={reserving} className="sm:mb-0.5">
            {reserving && <Loader2Icon className="animate-spin" />}
            Créer l’invitation
          </Button>
        </div>
      </form>

      {reserved.error && (
        <p role="alert" className="text-sm text-destructive">
          {reserved.error}
        </p>
      )}

      {reserved.link && (
        <ReservedLink
          invite={reserved}
          onSent={onDone}
          onClose={onDone}
          onCopied={() => window.setTimeout(onDone, 400)}
        />
      )}
    </div>
  );
}

/** Civility, first name and last name: what the interviewer needs to greet the candidate. */
export function IdentityFields({ id, values }: { id: string; values: Record<string, string | undefined> }) {
  const [civility, setCivility] = useState(values.civility ?? "");
  return (
    <div className="grid gap-3 sm:grid-cols-[9rem_1fr_1fr]">
      <Field>
        <FieldLabel htmlFor={`civility-${id}`}>Civilité</FieldLabel>
        <NativeSelect
          id={`civility-${id}`}
          name="civility"
          required
          // React empties the form after an error. A new menu then starts from what the recruiter chose.
          key={values.civility}
          defaultValue={values.civility ?? ""}
          onChange={(event) => setCivility(event.target.value)}
          className="w-full"
        >
          <NativeSelectOption value="" disabled>
            Choisir
          </NativeSelectOption>
          <NativeSelectOption value="madame">Madame</NativeSelectOption>
          <NativeSelectOption value="monsieur">Monsieur</NativeSelectOption>
          <NativeSelectOption value="unspecified">Non précisée</NativeSelectOption>
        </NativeSelect>
      </Field>
      <Field className="min-w-0">
        <FieldLabel htmlFor={`first-name-${id}`}>
          Prénom{civility !== "unspecified" && <span className="font-normal text-muted-foreground">(facultatif)</span>}
        </FieldLabel>
        <Input
          id={`first-name-${id}`}
          name="first_name"
          required={civility === "unspecified"}
          maxLength={60}
          defaultValue={values.first_name}
          autoComplete="off"
        />
      </Field>
      <Field className="min-w-0">
        <FieldLabel htmlFor={`last-name-${id}`}>Nom</FieldLabel>
        <Input
          id={`last-name-${id}`}
          name="last_name"
          required
          maxLength={60}
          defaultValue={values.last_name}
          autoComplete="off"
        />
      </Field>
    </div>
  );
}

export function AttemptsField({ id, defaultValue, className }: { id: string; defaultValue?: string; className?: string }) {
  return (
    <Field className={className}>
      <FieldLabel htmlFor={`attempts-${id}`}>Tentatives</FieldLabel>
      <NativeSelect id={`attempts-${id}`} name="max_attempts" defaultValue={defaultValue || "1"} className="w-full">
        {[1, 2, 3, 4, 5].map((n) => (
          <NativeSelectOption key={n} value={String(n)}>
            {n}
          </NativeSelectOption>
        ))}
      </NativeSelect>
    </Field>
  );
}

/** A link that was just created: copy it, or e-mail it to the candidate. */
export function ReservedLink({
  invite,
  onSent,
  onCopied,
  onClose,
}: {
  invite: InviteState;
  onSent: () => void;
  onCopied?: () => void;
  onClose?: () => void;
}) {
  const [sent, sendAction, sending] = useActionState(async (previous: InviteState, form: FormData) => {
    const next = await sendReservedInvite(previous, form);
    if (next.emailed) {
      toast.success(`E-mail envoyé à ${next.email}`);
      window.setTimeout(onSent, 600);
    }
    return next;
  }, EMPTY);
  const { link = "", email, sessionId, maxAttempts = 1 } = invite;
  const notice = sent.notice ?? invite.notice;

  return (
    <div className="min-w-0 space-y-2 rounded-lg border bg-muted/40 p-3">
      <div className="flex items-start justify-between gap-2">
        <p className="min-w-0 text-sm font-medium [overflow-wrap:anywhere]">
          {email}
          <span className="ml-2 font-normal text-muted-foreground">
            · {maxAttempts} tentative{maxAttempts > 1 ? "s" : ""}
          </span>
        </p>
        {onClose && (
          <Button type="button" variant="ghost" size="icon-xs" aria-label="Fermer" onClick={onClose}>
            <XIcon />
          </Button>
        )}
      </div>
      {invite.greetedAs && (
        <p className="text-sm text-muted-foreground">
          L’intervieweur commencera par « Bonjour {invite.greetedAs} ».
        </p>
      )}
      {notice && !sent.emailed && <p className="text-sm text-muted-foreground">{notice}</p>}
      <code className="block truncate rounded-md bg-background px-2.5 py-1.5 text-xs">{link}</code>
      <div className="flex flex-wrap gap-2">
        <CopyButton value={link} label="Copier le lien" size="sm" onCopied={onCopied} />
        {!sent.emailed && (
          <form action={sendAction}>
            <input type="hidden" name="sessionId" value={sessionId} />
            <input type="hidden" name="link" value={link} />
            <input type="hidden" name="email" value={email} />
            <input type="hidden" name="maxAttempts" value={String(maxAttempts)} />
            <Button type="submit" size="sm" disabled={sending}>
              {sending ? <Loader2Icon className="animate-spin" /> : <MailIcon />}
              Envoyer par e-mail
            </Button>
          </form>
        )}
        <Button asChild variant="ghost" size="sm">
          <a href={link} target="_blank" rel="noreferrer">
            <ExternalLinkIcon /> Ouvrir
          </a>
        </Button>
      </div>
      {sent.error && (
        <p role="alert" className="text-sm text-destructive">
          {sent.error}
        </p>
      )}
    </div>
  );
}
