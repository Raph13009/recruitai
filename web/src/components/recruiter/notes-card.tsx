"use client";

import { useActionState } from "react";
import { Loader2Icon } from "lucide-react";
import { EMPTY_FORM, type FormState } from "@/app/actions/form-state";
import { saveNotes } from "@/app/actions/reviews";
import type { AttemptKey } from "@/components/recruiter/criteria-view";
import { draftOf, hasConflict, isChanged, saved, typed, type NotesDraft } from "@/components/recruiter/notes-draft";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import type { InterviewReview } from "@/lib/db/types";
import { MAX_NOTES } from "@/lib/interview/criteria";

export type NotesDraftProps = {
  /** Null until something is typed. The parent keeps it, so that it survives a change of tab. */
  draft: NotesDraft | null;
  onDraft: (update: (draft: NotesDraft | null) => NotesDraft | null) => void;
};

/** Free notes about one attempt. Nothing is saved before the click, and never over notes that were not seen. */
export function NotesCard({
  attemptKey, review, draft: kept, onDraft,
}: NotesDraftProps & { attemptKey: AttemptKey; review: InterviewReview | null }) {
  const page = { notes: review?.notes ?? "", version: review?.notes_version ?? 0 };
  const draft = draftOf(kept, page);
  const changed = isChanged(draft);
  const conflict = hasConflict(draft);

  const [state, action, pending] = useActionState(async (previous: FormState, formData: FormData) => {
    const next = await saveNotes(previous, formData);
    const { values } = next;
    if (values) onDraft((d) => saved(draftOf(d, page), { notes: values.notes, version: Number(values.version) }));
    return next;
  }, EMPTY_FORM);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="display text-2xl font-semibold">Notes personnelles</CardTitle>
        <CardDescription>Visibles par les recruteurs de votre agence, jamais par le candidat.</CardDescription>
      </CardHeader>
      <CardContent>
        <form action={action} className="space-y-3">
          <input type="hidden" name="session" value={attemptKey.sessionId} />
          <input type="hidden" name="attempt" value={attemptKey.attempt} />
          <input type="hidden" name="version" value={draft.latest.version} />
          <Textarea
            name="notes"
            aria-label="Notes personnelles"
            placeholder="Vos remarques sur cet entretien"
            className="min-h-28"
            maxLength={MAX_NOTES}
            value={draft.text}
            onChange={(e) => {
              const { value } = e.target;
              onDraft((d) => typed(draftOf(d, page), value));
            }}
          />
          {conflict && !pending && (
            <div role="alert" className="space-y-2 rounded-xl bg-warning/10 px-4 py-3 text-sm">
              <p className="font-medium">Ces notes ont été modifiées entre-temps. Votre texte n’est pas enregistré.</p>
              <p className="text-muted-foreground">Version enregistrée :</p>
              <p className="whitespace-pre-wrap break-words">{draft.latest.notes || "(vide)"}</p>
              <Button type="button" variant="outline" size="sm" onClick={() => onDraft(() => null)}>
                Reprendre cette version
              </Button>
            </div>
          )}
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <Button type="submit" size="sm" disabled={pending || !changed}>
              {pending && <Loader2Icon className="animate-spin" />} {conflict ? "La remplacer par mon texte" : "Enregistrer"}
            </Button>
            {state.error && changed && !conflict && !pending ? (
              <p role="alert" className="text-destructive">{state.error}</p>
            ) : (
              <p role="status" className="text-muted-foreground">
                {pending ? "Enregistrement…" : changed ? "Modifications non enregistrées" : state.ok ? "Notes enregistrées" : ""}
              </p>
            )}
            <span className="ml-auto text-xs tabular-nums text-muted-foreground">
              {draft.text.length} / {MAX_NOTES}
            </span>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
