"use client";

import { useActionState } from "react";
import { Loader2Icon } from "lucide-react";
import { EMPTY_FORM } from "@/app/actions/form-state";
import { submitSupportTicket } from "@/app/actions/support";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

const CATEGORIES = [
  { value: "bug", label: "Bug — quelque chose ne marche pas" },
  { value: "access", label: "Problème d’accès — connexion, droits, lien" },
  { value: "question", label: "Question — comment faire X ?" },
  { value: "other", label: "Autre" },
] as const;

export function SupportTicketForm() {
  const [state, action, pending] = useActionState(submitSupportTicket, EMPTY_FORM);
  const errors = state.fieldErrors ?? {};
  const values = state.values ?? {};

  return (
    <form action={action} className="space-y-5">
      <FieldGroup>
        <Field data-invalid={Boolean(errors.category)}>
          <FieldLabel htmlFor="support-category">Catégorie</FieldLabel>
          <select
            id="support-category"
            name="category"
            defaultValue={values.category || "bug"}
            required
            aria-invalid={Boolean(errors.category)}
            className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
          >
            {CATEGORIES.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
          {errors.category && <FieldError>{errors.category}</FieldError>}
        </Field>

        <Field data-invalid={Boolean(errors.subject)}>
          <FieldLabel htmlFor="support-subject">Sujet</FieldLabel>
          <Input
            id="support-subject"
            name="subject"
            placeholder="Ex. L’entretien ne démarre pas"
            defaultValue={values.subject}
            maxLength={120}
            required
            aria-invalid={Boolean(errors.subject)}
          />
          {errors.subject && <FieldError>{errors.subject}</FieldError>}
        </Field>

        <Field data-invalid={Boolean(errors.message)}>
          <FieldLabel htmlFor="support-message">Décrivez le problème</FieldLabel>
          <Textarea
            id="support-message"
            name="message"
            rows={6}
            placeholder="Que s’est-il passé ? Sur quelle page ? Qu’attendiez-vous ?"
            defaultValue={values.message}
            maxLength={5000}
            required
            aria-invalid={Boolean(errors.message)}
          />
          {errors.message && <FieldError>{errors.message}</FieldError>}
        </Field>
      </FieldGroup>

      {state.error && (
        <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {state.error}
        </p>
      )}
      {state.ok && state.message && (
        <p role="status" className="rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground">
          {state.message}
        </p>
      )}

      <Button type="submit" disabled={pending}>
        {pending ? <Loader2Icon className="animate-spin" /> : null}
        Envoyer au support
      </Button>
    </form>
  );
}
