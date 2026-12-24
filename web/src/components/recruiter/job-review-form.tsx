"use client";

import Link from "next/link";
import { useActionState } from "react";
import { CheckIcon, Loader2Icon } from "lucide-react";
import { EMPTY_FORM } from "@/app/actions/form-state";
import { saveJobReview } from "@/app/actions/jobs";
import { keepForm } from "@/components/recruiter/keep-form";
import { KeyPointsField } from "@/components/recruiter/key-points-field";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

type Props = { jobId: string; title: string; tasks: string; context: string; keyPoints: string[] };

/**
 * What the recruiter can check after the creation. The job is already open: leaving without saving is fine.
 * Each field has its saved value as key: a save elsewhere on the page only replaces the field that it changed.
 */
export function JobReviewForm({ jobId, title, tasks, context, keyPoints }: Props) {
  const [state, action, pending] = useActionState(saveJobReview, EMPTY_FORM);
  const errors = state.fieldErrors ?? {};
  return (
    <form action={action} onSubmit={keepForm(action)} className="space-y-6">
      <input type="hidden" name="id" value={jobId} />
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Points clés à aborder</CardTitle>
          <CardDescription>
            L’intervieweur interroge le candidat sur chacun de ces points, et le compte rendu les reprend.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <KeyPointsField key={keyPoints.join("\n")} initial={keyPoints} error={errors.key_points} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Le poste</CardTitle>
          <CardDescription>L’intervieweur répond aux questions du candidat avec ces informations.</CardDescription>
        </CardHeader>
        <CardContent>
          <FieldGroup>
            <Field data-invalid={Boolean(errors.job_title)}>
              <FieldLabel htmlFor="job_title">Intitulé</FieldLabel>
              <Input key={title} id="job_title" name="job_title" defaultValue={title} maxLength={120} required aria-invalid={Boolean(errors.job_title)} />
              {errors.job_title && <FieldError>{errors.job_title}</FieldError>}
            </Field>
            <Field data-invalid={Boolean(errors.tasks)}>
              <FieldLabel htmlFor="tasks">Missions</FieldLabel>
              <Textarea key={tasks} id="tasks" name="tasks" defaultValue={tasks} rows={3} aria-invalid={Boolean(errors.tasks)} />
              {errors.tasks && <FieldError>{errors.tasks}</FieldError>}
            </Field>
            <Field data-invalid={Boolean(errors.context)}>
              <FieldLabel htmlFor="context">Contexte</FieldLabel>
              <Textarea key={context} id="context" name="context" defaultValue={context} rows={8} aria-invalid={Boolean(errors.context)} />
              {errors.context ? (
                <FieldError>{errors.context}</FieldError>
              ) : (
                <FieldDescription>Entreprise, équipe, avantages, suite du recrutement…</FieldDescription>
              )}
            </Field>
          </FieldGroup>
        </CardContent>
      </Card>

      {state.error && (
        <p role="alert" className="rounded-lg bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {state.error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="lg" disabled={pending}>
          {pending ? <Loader2Icon className="animate-spin" /> : <CheckIcon />}
          Enregistrer
        </Button>
        <Button asChild variant="ghost" size="lg">
          <Link href={`/recruiter/jobs/${jobId}`}>Passer cette étape</Link>
        </Button>
      </div>
    </form>
  );
}
