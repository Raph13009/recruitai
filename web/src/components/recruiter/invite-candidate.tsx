"use client";

import { useActionState, useEffect, useState } from "react";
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
  const [sent, sendAction, sending] = useActionState(sendReservedInvite, EMPTY);
  const [panelOpen, setPanelOpen] = useState(true);

  const link = sent.link ?? reserved.link;
  const email = sent.email ?? reserved.email;
  const sessionId = sent.sessionId ?? reserved.sessionId;
  const maxAttempts = sent.maxAttempts ?? reserved.maxAttempts ?? 1;
  const notice = sent.notice ?? reserved.notice;
  const error = sent.error ?? reserved.error;
  const emailed = Boolean(sent.emailed);
  const showPanel = panelOpen && Boolean(link && sessionId && email);

  useEffect(() => {
    if (!emailed) return;
    toast.success(`E-mail envoyé à ${email}`);
    const timer = window.setTimeout(() => onDone(), 600);
    return () => window.clearTimeout(timer);
  }, [emailed, email, onDone]);

  function closePanel() {
    setPanelOpen(false);
    onDone();
  }

  return (
    <div className="space-y-4">
      <form action={reserveAction} className="space-y-3">
        <input type="hidden" name="jobId" value={jobId} />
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
              autoComplete="email"
            />
          </Field>
          <Field className="w-full sm:w-28">
            <FieldLabel htmlFor={`attempts-${jobId}`}>Tentatives</FieldLabel>
            <NativeSelect id={`attempts-${jobId}`} name="max_attempts" defaultValue="1" className="w-full">
              {[1, 2, 3, 4, 5].map((n) => (
                <NativeSelectOption key={n} value={String(n)}>
                  {n}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </Field>
          <Button type="submit" disabled={reserving} className="sm:mb-0.5">
            {reserving && <Loader2Icon className="animate-spin" />}
            Valider
          </Button>
        </div>
      </form>

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}

      {showPanel && (
        <div className="space-y-2 rounded-lg border bg-muted/40 p-3">
          <div className="flex items-start justify-between gap-2">
            <p className="text-sm font-medium">
              {email}
              <span className="ml-2 font-normal text-muted-foreground">
                · {maxAttempts} tentative{maxAttempts > 1 ? "s" : ""}
              </span>
            </p>
            <Button type="button" variant="ghost" size="icon-xs" aria-label="Fermer" onClick={closePanel}>
              <XIcon />
            </Button>
          </div>
          {notice && !emailed && <p className="text-sm text-muted-foreground">{notice}</p>}
          <code className="block truncate rounded-md bg-background px-2.5 py-1.5 text-xs">{link}</code>
          <div className="flex flex-wrap gap-2">
            <CopyButton
              value={link!}
              label="Copier le lien"
              size="sm"
              onCopied={() => {
                window.setTimeout(() => onDone(), 400);
              }}
            />
            {!emailed && (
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
        </div>
      )}
    </div>
  );
}
