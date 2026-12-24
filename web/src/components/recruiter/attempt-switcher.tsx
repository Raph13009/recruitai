"use client";

import { useState } from "react";
import { RadioIcon } from "lucide-react";
import type { AttemptPane } from "@/components/recruiter/attempt-panes";
import { AttemptReview, type ReviewedSession } from "@/components/recruiter/attempt-review";
import type { NotesDraftProps } from "@/components/recruiter/notes-card";
import type { NotesDraft } from "@/components/recruiter/notes-draft";
import { TranscriptView } from "@/components/recruiter/report-view";
import { Card, CardContent } from "@/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

type Props = {
  session: ReviewedSession;
  attempts: AttemptPane[];
  persona: string;
  /** Default tab: latest attempt that has a report, else the last slot. */
  defaultAttempt: number;
  inProgress?: boolean;
};

export function AttemptSwitcher({ session, attempts, persona, defaultAttempt, inProgress }: Props) {
  // A hidden tab is unmounted: unsaved notes are kept here.
  const [drafts, setDrafts] = useState<Record<number, NotesDraft | null>>({});
  const notesOf = (attempt: number): NotesDraftProps => ({
    draft: drafts[attempt] ?? null,
    onDraft: (update) => setDrafts((all) => ({ ...all, [attempt]: update(all[attempt] ?? null) })),
  });

  if (attempts.length <= 1) {
    const only = attempts[0];
    return <AttemptBody session={session} pane={only} persona={persona} notes={notesOf(1)} inProgress={inProgress} />;
  }

  return (
    <Tabs defaultValue={String(defaultAttempt)} className="gap-4">
      <TabsList variant="default" className="h-9">
        {attempts.map((pane) => (
          <TabsTrigger key={pane.attempt} value={String(pane.attempt)} className="px-3">
            Entretien {pane.attempt}
          </TabsTrigger>
        ))}
      </TabsList>
      {attempts.map((pane) => (
        <TabsContent key={pane.attempt} value={String(pane.attempt)}>
          <AttemptBody
            session={session}
            pane={pane}
            persona={persona}
            notes={notesOf(pane.attempt)}
            inProgress={inProgress && pane.attempt === defaultAttempt}
          />
        </TabsContent>
      ))}
    </Tabs>
  );
}

function AttemptBody({
  session,
  pane,
  persona,
  notes,
  inProgress,
}: {
  session: ReviewedSession;
  pane: AttemptPane | undefined;
  persona: string;
  notes: NotesDraftProps;
  inProgress?: boolean;
}) {
  if (!pane) return null;
  if (pane.report) {
    return <AttemptReview session={session} pane={pane} report={pane.report} persona={persona} notes={notes} />;
  }
  if (inProgress || pane.transcript.length > 0) {
    return (
      <div className="grid gap-6 lg:grid-cols-[1.25fr_1fr]">
        <Card>
          <CardContent>
            <Empty>
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <RadioIcon />
                </EmptyMedia>
                <EmptyTitle>Entretien en cours</EmptyTitle>
                <EmptyDescription>
                  Le compte rendu est créé à la fin de l’appel. Si le candidat a fermé la page sans terminer, closez
                  l’entretien pour obtenir le compte rendu de ce qui a été dit.
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          </CardContent>
        </Card>
        <TranscriptView turns={pane.transcript} persona={persona} />
      </div>
    );
  }
  return (
    <Card>
      <CardContent>
        <Empty>
          <EmptyHeader>
            <EmptyTitle>Pas encore d’entretien {pane.attempt}</EmptyTitle>
            <EmptyDescription>
              Aucun compte rendu pour cette tentative. Le candidat peut encore utiliser le lien s’il reste des essais.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      </CardContent>
    </Card>
  );
}
