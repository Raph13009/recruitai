"use client";

import Link from "next/link";
import { AlertTriangleIcon, Loader2Icon, MailIcon, PhoneOffIcon, RotateCcwIcon, SendIcon } from "lucide-react";
import { CriteriaView, type AttemptKey } from "@/components/recruiter/criteria-view";
import { MomentButton, Proof, quoted, type SeekProps } from "@/components/recruiter/proof";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import type { InterviewAnalysis } from "@/lib/interview/analysis";
import { contradictionsOf, SAID_IN_INTERVIEW, WRITTEN_IN_CV, type Contradiction } from "@/lib/interview/contradictions";
import { ANSWER_LABELS, type CriteriaReview } from "@/lib/interview/criteria";
import { describeSpeech, NOT_MEASURED, type SpeechIndicators } from "@/lib/interview/speech";
import { cn } from "@/lib/utils";

export type AnalysisProgress = "waiting" | "running" | "failed";

type AnalysisProps = SeekProps & {
  attemptKey: AttemptKey;
  speech: SpeechIndicators;
  review: CriteriaReview | undefined;
};

/** What the candidate said, criterion by criterion and subject by subject, with the proof of each point. */
export function AnalysisView({
  analysis,
  progress,
  onRetry,
  ...rest
}: AnalysisProps & { analysis: InterviewAnalysis | null; progress: AnalysisProgress; onRetry: () => void }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="display text-2xl font-semibold">Analyse de l’entretien</CardTitle>
        <CardDescription>
          Relevé par une IA à partir de la transcription, avec les mots du candidat, et comparé au CV quand il y en a un.
          Une appréciation par critère du poste, aucune note globale.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6 text-sm">
        {analysis ? (
          <AnalysisBody analysis={analysis} {...rest} />
        ) : progress === "failed" ? (
          <div className="flex flex-wrap items-center gap-3">
            <p role="alert">L’analyse n’a pas pu être faite. Le compte rendu factuel reste disponible.</p>
            <Button type="button" variant="outline" size="sm" onClick={onRetry}>
              <RotateCcwIcon /> Relancer l’analyse
            </Button>
          </div>
        ) : (
          <p role="status" className="flex items-center gap-2 text-muted-foreground">
            <Loader2Icon className="size-4 animate-spin" />
            {progress === "running" ? "Analyse en cours…" : "L’analyse arrive quelques minutes après l’entretien."}
          </p>
        )}
      </CardContent>
    </Card>
  );
}

/** Too little was said: the recruiter gets the next step instead of an analysis. */
export function IncompleteView({ jobId, candidateEmail }: { jobId: string; candidateEmail: string | null }) {
  return (
    <Card>
      <CardContent>
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <PhoneOffIcon />
            </EmptyMedia>
            <EmptyTitle>Entretien incomplet — analyse non disponible</EmptyTitle>
            <EmptyDescription>
              Le candidat a quitté l’entretien avant d’avoir répondu à assez de questions. Envoyez-lui un nouveau lien ou
              contactez-le.
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent className="flex-row flex-wrap justify-center">
            <Button asChild size="sm">
              <Link href={`/recruiter/jobs/${jobId}#inviter`}>
                <SendIcon /> Envoyer un nouveau lien
              </Link>
            </Button>
            {candidateEmail && (
              <Button asChild variant="outline" size="sm">
                <a href={`mailto:${encodeURIComponent(candidateEmail).replace("%40", "@")}`}>
                  <MailIcon /> Contacter le candidat
                </a>
              </Button>
            )}
          </EmptyContent>
        </Empty>
      </CardContent>
    </Card>
  );
}

/** A version 1 analysis has neither criteria nor hard questions: their sections are left out. */
function AnalysisBody({
  analysis,
  attemptKey,
  speech,
  review,
  ...seek
}: AnalysisProps & { analysis: InterviewAnalysis }) {
  const unanswered = analysis.to_check.filter((c) => c.kind !== "contradiction");
  return (
    <>
      <Contradictions items={contradictionsOf(analysis)} {...seek} />

      <section>
        <h3 className="font-semibold">Résumé</h3>
        <p className="mt-2 leading-relaxed">{analysis.summary.join(" ")}</p>
      </section>

      {analysis.criteria && (
        <CriteriaView attemptKey={attemptKey} criteria={analysis.criteria} review={review} {...seek} />
      )}

      <section>
        <h3 className="font-semibold">Points clés</h3>
        <dl className="mt-1 divide-y">
          {analysis.key_points.map((point) => (
            <div key={point.label} className="grid gap-1 py-3 sm:grid-cols-[11rem_1fr] sm:gap-4">
              <dt className="font-medium text-muted-foreground">{point.label}</dt>
              <dd>
                {point.status === "covered" ? (
                  <Proof label={point.label} statement={point.statement} evidence={point.evidence} {...seek} />
                ) : (
                  <span className="text-muted-foreground">Non abordé</span>
                )}
              </dd>
            </div>
          ))}
        </dl>
      </section>

      {Boolean(analysis.hard_questions?.length) && (
        <section>
          <h3 className="font-semibold">Questions exigeantes et relances</h3>
          <ul className="mt-1 divide-y">
            {analysis.hard_questions?.map((item, i) => (
              <li key={i} className="space-y-1.5 py-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="outline" className={cn("h-6 px-2.5", item.answer === "contradiction" && "border-warning text-warning")}>
                    {ANSWER_LABELS[item.answer]}
                  </Badge>
                  <span className="text-muted-foreground">Question : {quoted(item.question.quote)}</span>
                </div>
                <Proof label="Question exigeante" statement={item.statement} evidence={item.evidence} {...seek} />
              </li>
            ))}
          </ul>
        </section>
      )}

      {unanswered.length > 0 && (
        <section>
          <h3 className="font-semibold">À vérifier</h3>
          <ul className="mt-1 divide-y">
            {unanswered.map((item, i) => (
              <li key={i} className="py-3">
                <Proof label="À vérifier" statement={item.statement} evidence={item.evidence} {...seek} />
              </li>
            ))}
          </ul>
        </section>
      )}

      <Speech speech={speech} />

      {analysis.approximate_times && <p className="text-xs text-muted-foreground">Repères approximatifs</p>}
    </>
  );
}

function Contradictions({ items, momentOf, onSeek }: SeekProps & { items: Contradiction[] }) {
  if (!items.length) return null;
  return (
    <section className="rounded-xl border-2 border-warning bg-warning/10 p-4">
      <h3 className="flex items-center gap-2 text-base font-semibold text-warning">
        <AlertTriangleIcon className="size-5" />
        {items.length > 1 ? `${items.length} contradictions à éclaircir` : "Contradiction à éclaircir"}
      </h3>
      <ul className="mt-3 space-y-4">
        {items.map((item, i) => {
          const said = item.evidence.map((e, n) => {
            const moment = momentOf(e.turn_id);
            return (
              <Quote key={n} text={e.quote}>
                {moment && <MomentButton label={`Contradiction, citation ${n + 1}`} moment={moment} onSeek={onSeek} />}
              </Quote>
            );
          });
          return (
            <li key={i} className="space-y-2">
              <p className="font-medium leading-relaxed">{item.statement}</p>
              {item.cv_quotes ? (
                <div className="grid gap-3 sm:grid-cols-2 sm:gap-2">
                  <Source title={SAID_IN_INTERVIEW}>{said}</Source>
                  <Source title={WRITTEN_IN_CV}>{item.cv_quotes.map((text, n) => <Quote key={n} text={text} />)}</Source>
                </div>
              ) : (
                <div className="grid gap-2 sm:grid-cols-2">{said}</div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Source({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0 space-y-1.5">
      <p className="text-xs font-semibold">{title}</p>
      {children}
    </div>
  );
}

function Quote({ text, children }: { text: string; children?: React.ReactNode }) {
  return (
    <blockquote className="flex items-start justify-between gap-2 rounded-lg bg-background p-3 leading-relaxed ring-1 ring-warning/30">
      <span className="min-w-0 [overflow-wrap:anywhere]">{quoted(text)}</span>
      {children}
    </blockquote>
  );
}

function Speech({ speech }: { speech: SpeechIndicators }) {
  return (
    <section>
      <h3 className="font-semibold">Indicateurs d’expression</h3>
      <p className="mt-1 text-xs text-muted-foreground">
        Mesurés sur le texte et les horaires de la transcription. Ils ne disent rien de la qualité des réponses et ne
        comptent dans aucun critère.
      </p>
      <dl className="mt-3 grid grid-cols-2 gap-2 xl:grid-cols-4">
        {describeSpeech(speech).map(({ label, value }) => (
          <div key={label} className="rounded-lg bg-muted/60 p-3">
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className={cn("mt-1 font-medium", value === NOT_MEASURED && "font-normal text-muted-foreground")}>{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
