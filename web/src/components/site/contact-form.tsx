"use client";

import { useActionState, useEffect, useState } from "react";
import { Loader2Icon } from "lucide-react";
import { submitContact } from "@/app/actions/contact";
import { EMPTY_FORM } from "@/app/actions/form-state";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

export function ContactForm({ className }: { className?: string }) {
  const [state, action, pending] = useActionState(submitContact, EMPTY_FORM);
  const [kind, setKind] = useState<"contact" | "devis">("contact");

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.has("devis")) setKind("devis");
  }, []);

  useEffect(() => {
    if (state.ok) window.scrollTo({ top: 0, behavior: "smooth" });
  }, [state.ok]);

  if (state.ok) {
    return (
      <div
        role="status"
        className={cn("rounded-2xl bg-primary/10 px-6 py-8 text-center ring-1 ring-primary/20", className)}
      >
        <p className="headline text-2xl text-foreground/90">Message envoyé</p>
        <p className="mt-3 text-muted-foreground">{state.message}</p>
      </div>
    );
  }

  return (
    <form action={action} className={cn("space-y-5", className)} noValidate>
      <input type="text" name="website" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden />
      <input type="hidden" name="kind" value={kind} />
      <FieldGroup>
        <div className="grid gap-2 sm:grid-cols-2">
          {(
            [
              { id: "contact", label: "Nous contacter" },
              { id: "devis", label: "Demander un devis" },
            ] as const
          ).map((option) => (
            <button
              key={option.id}
              type="button"
              onClick={() => setKind(option.id)}
              className={cn(
                "flex items-center justify-center rounded-xl border px-4 py-3 text-sm font-medium transition-colors",
                kind === option.id
                  ? "border-primary bg-primary/10 text-primary"
                  : "border-border bg-card text-foreground/75 hover:bg-secondary",
              )}
            >
              {option.label}
            </button>
          ))}
        </div>

        <div className="grid gap-5 sm:grid-cols-2">
          <Field data-invalid={!!state.fieldErrors?.name || undefined}>
            <FieldLabel htmlFor="name">Nom</FieldLabel>
            <Input
              id="name"
              name="name"
              autoComplete="name"
              placeholder="Alice Martin"
              defaultValue={state.values?.name}
              required
              aria-invalid={!!state.fieldErrors?.name || undefined}
            />
            {state.fieldErrors?.name && <FieldError>{state.fieldErrors.name}</FieldError>}
          </Field>
          <Field data-invalid={!!state.fieldErrors?.email || undefined}>
            <FieldLabel htmlFor="email">E-mail pro</FieldLabel>
            <Input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              placeholder="vous@agence.fr"
              defaultValue={state.values?.email}
              required
              aria-invalid={!!state.fieldErrors?.email || undefined}
            />
            {state.fieldErrors?.email && <FieldError>{state.fieldErrors.email}</FieldError>}
          </Field>
        </div>

        <div className="grid gap-5 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor="company">Société</FieldLabel>
            <Input
              id="company"
              name="company"
              autoComplete="organization"
              placeholder="Nom de l’agence"
              defaultValue={state.values?.company}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="phone">Téléphone</FieldLabel>
            <Input
              id="phone"
              name="phone"
              type="tel"
              autoComplete="tel"
              placeholder="+33 6 …"
              defaultValue={state.values?.phone}
            />
          </Field>
        </div>

        <Field data-invalid={!!state.fieldErrors?.message || undefined}>
          <FieldLabel htmlFor="message">Votre besoin</FieldLabel>
          <Textarea
            id="message"
            name="message"
            rows={6}
            placeholder="Volume de recrutements, métiers, délais, contexte…"
            defaultValue={state.values?.message}
            required
            aria-invalid={!!state.fieldErrors?.message || undefined}
            className="min-h-32"
          />
          {state.fieldErrors?.message && <FieldError>{state.fieldErrors.message}</FieldError>}
        </Field>

        {state.error && (
          <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {state.error}
          </p>
        )}

        <Field>
          <Button type="submit" size="lg" disabled={pending} className="w-full sm:w-auto">
            {pending && <Loader2Icon className="animate-spin" />}
            Envoyer
          </Button>
        </Field>
      </FieldGroup>
    </form>
  );
}
