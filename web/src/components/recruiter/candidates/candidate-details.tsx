"use client";

import { startTransition, useActionState, useState } from "react";
import { Loader2Icon, PencilIcon } from "lucide-react";
import { toast } from "sonner";
import { updateCandidateDetails } from "@/app/actions/candidates";
import { EMPTY_FORM, type FormState } from "@/app/actions/form-state";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import type { CandidateView } from "@/lib/ats/views";

const CIVILITIES = { madame: "Madame", monsieur: "Monsieur", unspecified: "Non précisée" };

const FIELDS = [
  { name: "first_name", label: "Prénom", type: "text", max: 60 },
  { name: "last_name", label: "Nom", type: "text", max: 60 },
  { name: "email", label: "E-mail", type: "email", max: 254 },
  { name: "phone", label: "Téléphone", type: "tel", max: 40 },
] as const;

/** Contact details, read or edited in place. */
export function CandidateDetails({ candidate }: { candidate: CandidateView }) {
  const [editing, setEditing] = useState(false);
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Coordonnées</CardTitle>
        {!editing && (
          <CardAction>
            <Button type="button" variant="outline" size="sm" onClick={() => setEditing(true)}>
              <PencilIcon /> Modifier
            </Button>
          </CardAction>
        )}
      </CardHeader>
      <CardContent>
        {editing ? (
          <EditForm candidate={candidate} onDone={() => setEditing(false)} />
        ) : (
          <dl className="divide-y text-sm">
            <Row label="Civilité" value={candidate.civility && CIVILITIES[candidate.civility]} missing="Non précisée" />
            {FIELDS.map(({ name, label }) => (
              <Row key={name} label={label} value={candidate[name]} missing={name === "email" ? "À compléter" : "—"} />
            ))}
          </dl>
        )}
      </CardContent>
    </Card>
  );
}

function Row({ label, value, missing }: { label: string; value: string | null; missing: string }) {
  return (
    <div className="grid grid-cols-[6rem_1fr] gap-3 py-2">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="[overflow-wrap:anywhere]">{value ?? <span className="text-muted-foreground">{missing}</span>}</dd>
    </div>
  );
}

function EditForm({ candidate, onDone }: { candidate: CandidateView; onDone: () => void }) {
  const [state, action, pending] = useActionState(async (previous: FormState, form: FormData): Promise<FormState> => {
    try {
      const next = await updateCandidateDetails(previous, form);
      if (next.ok) {
        toast.success(next.message ?? "Coordonnées enregistrées");
        onDone();
      }
      return next;
    } catch {
      return { error: "Le serveur n’a pas répondu. Vérifiez votre connexion, puis réessayez." };
    }
  }, EMPTY_FORM);
  return (
    <form
      className="grid gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        startTransition(() => action(form));
      }}
    >
      <input type="hidden" name="id" value={candidate.id} />
      <Field>
        <FieldLabel htmlFor="fiche-civility">Civilité</FieldLabel>
        <NativeSelect
          id="fiche-civility"
          name="civility"
          defaultValue={candidate.civility ?? "unspecified"}
          className="w-full"
          autoFocus
        >
          {Object.entries(CIVILITIES).map(([value, label]) => (
            <NativeSelectOption key={value} value={value}>
              {label}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </Field>
      {FIELDS.map(({ name, label, type, max }) => {
        const error = state.fieldErrors?.[name];
        return (
          <Field key={name} data-invalid={Boolean(error)}>
            <FieldLabel htmlFor={`fiche-${name}`}>{label}</FieldLabel>
            <Input
              id={`fiche-${name}`}
              name={name}
              type={type}
              maxLength={max}
              defaultValue={candidate[name] ?? ""}
              autoComplete="off"
              aria-invalid={Boolean(error)}
            />
            {error && <FieldError>{error}</FieldError>}
          </Field>
        );
      })}
      {state.error && (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      )}
      <div className="mt-1 flex justify-end gap-2">
        <Button type="button" variant="outline" disabled={pending} onClick={onDone}>
          Annuler
        </Button>
        <Button type="submit" disabled={pending}>
          {pending && <Loader2Icon className="animate-spin" />}
          Enregistrer
        </Button>
      </div>
    </form>
  );
}
