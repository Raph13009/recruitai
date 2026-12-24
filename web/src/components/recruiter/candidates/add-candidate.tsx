"use client";

import { startTransition, useActionState, useState } from "react";
import { Loader2Icon, UserPlusIcon } from "lucide-react";
import { toast } from "sonner";
import { addCandidate } from "@/app/actions/candidates";
import { EMPTY_FORM, type FormState } from "@/app/actions/form-state";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";

/** Quick add: the e-mail is enough. `blockedBy`: id of the text that says why nobody can be added. */
export function AddCandidate({ jobId, blockedBy }: { jobId?: string; blockedBy?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" disabled={Boolean(blockedBy)} aria-describedby={blockedBy}>
          <UserPlusIcon /> Ajouter un candidat
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Ajouter un candidat</DialogTitle>
          <DialogDescription>
            {jobId ? "Une adresse e-mail suffit." : "Une adresse e-mail suffit. Il rejoint les candidatures spontanées."}
          </DialogDescription>
        </DialogHeader>
        <AddForm jobId={jobId} onDone={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}

function AddForm({ jobId, onDone }: { jobId?: string; onDone: () => void }) {
  const [state, action, pending] = useActionState(async (previous: FormState, form: FormData): Promise<FormState> => {
    try {
      const next = await addCandidate(previous, form);
      if (next.ok) {
        toast.success(next.message ?? "Candidat ajouté");
        onDone();
      }
      return next;
    } catch {
      return { error: "Le serveur n’a pas répondu. Vérifiez votre connexion, puis réessayez." };
    }
  }, EMPTY_FORM);
  return (
    <form
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        startTransition(() => action(form));
      }}
    >
      {jobId && <input type="hidden" name="jobId" value={jobId} />}
      <Field data-invalid={Boolean(state.fieldErrors?.email)}>
        <FieldLabel htmlFor="ajout-email">E-mail</FieldLabel>
        <Input
          id="ajout-email"
          name="email"
          type="email"
          required
          maxLength={254}
          placeholder="candidat@exemple.fr"
          autoComplete="off"
          aria-invalid={Boolean(state.fieldErrors?.email)}
        />
        {state.fieldErrors?.email && <FieldError>{state.fieldErrors.email}</FieldError>}
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        {(
          [
            ["first_name", "Prénom"],
            ["last_name", "Nom"],
          ] as const
        ).map(([name, label]) => (
          <Field key={name} data-invalid={Boolean(state.fieldErrors?.[name])}>
            <FieldLabel htmlFor={`ajout-${name}`}>
              {label} <span className="font-normal text-muted-foreground">(facultatif)</span>
            </FieldLabel>
            <Input
              id={`ajout-${name}`}
              name={name}
              maxLength={60}
              autoComplete="off"
              aria-invalid={Boolean(state.fieldErrors?.[name])}
            />
            {state.fieldErrors?.[name] && <FieldError>{state.fieldErrors[name]}</FieldError>}
          </Field>
        ))}
      </div>
      {state.error && (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      )}
      <DialogFooter>
        <Button type="submit" disabled={pending}>
          {pending && <Loader2Icon className="animate-spin" />}
          Ajouter
        </Button>
      </DialogFooter>
    </form>
  );
}
