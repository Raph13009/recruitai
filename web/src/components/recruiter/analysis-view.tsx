"use client";

import Link from "next/link";
import { AlertTriangleIcon, CircleDashedIcon, Loader2Icon, MailIcon, PhoneOffIcon, RotateCcwIcon, SendIcon } from "lucide-react";
import { CriteriaView, type AttemptKey } from "@/components/recruiter/criteria-view";
import { MomentButton, Proof, quoted, type SeekProps } from "@/components/recruiter/proof";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import type { InterviewAnalysis } from "@/lib/interview/analysis";
import type { InterviewReport, ReportFact } from "@/lib/interview/report";
import { factsBySubject, leftoverFacts, type SubjectFacts } from "@/lib/interview/subject-facts";
import { formatEur } from "@/lib/format";
import { formatFrDate, isIsoDate } from "@/lib/job";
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
  report,
  ...rest
}: AnalysisProps & {
  analysis: InterviewAnalysis | null;
  progress: AnalysisProgress;
  onRetry: () => void;
  report: InterviewReport;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="display text-2xl font-semibold">Analyse de l’entretien</CardTitle>
      </CardHeader>
      <CardContent className="space-y-6 text-sm">
        {analysis ? (
          <AnalysisBody analysis={analysis} report={report} {...rest} />
        ) : progress === "failed" ? (
          <div className="flex flex-wrap items-center gap-3">
            <p role="alert">L’analyse n’a pas pu être faite. Les déclarations du candidat restent ci-dessous.</p>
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
        {!analysis && <DeclaredOnly report={report} />}
      </CardContent>
    </Card>
  );
}

/** Too little was said: the recruiter gets the next step instead of an analysis. */
export function IncompleteView({ inviteHref, candidateEmail }: { inviteHref: string; candidateEmail: string | null }) {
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
              <Link href={inviteHref}>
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
  report,
  attemptKey,
  speech,
  review,
  ...seek
}: AnalysisProps & { analysis: InterviewAnalysis; report: InterviewReport }) {
  const unanswered = analysis.to_check.filter((c) => c.kind !== "contradiction");
  const labels = analysis.key_points.map((point) => point.label);
  const subjects = factsBySubject(labels, report);
  const leftovers = leftoverFacts(labels, report);
  return (
    <>
      <Contradictions items={contradictionsOf(analysis)} {...seek} />

      <section className="rounded-2xl bg-accent/70 px-4 py-4 ring-1 ring-primary/15">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-primary">Résumé</h3>
        <p className="mt-2 text-base leading-relaxed text-foreground">{analysis.summary.join(" ")}</p>
      </section>

      {analysis.criteria && (
        <CriteriaView attemptKey={attemptKey} criteria={analysis.criteria} review={review} {...seek} />
      )}

      <section>
        <h3 className="font-semibold">Points clés</h3>
        <dl className="mt-1 divide-y">
          {analysis.key_points.map((point) => {
            const facts = subjects.get(point.label) ?? [];
            return (
              <div key={point.label} className="grid gap-1 py-3 sm:grid-cols-[11rem_1fr] sm:gap-4">
                <dt className="font-medium text-muted-foreground">{point.label}</dt>
                <dd className="space-y-2">
                  {point.status === "covered" ? (
                    <Proof label={point.label} statement={point.statement} evidence={point.evidence} {...seek} />
                  ) : facts.length === 0 ? (
                    <span className="text-muted-foreground">Non abordé</span>
                  ) : null}
                  <SubjectFactList groups={facts} hideLabel={point.label} />
                </dd>
              </div>
            );
          })}
          {leftovers.length > 0 && (
            <div className="grid gap-1 py-3 sm:grid-cols-[11rem_1fr] sm:gap-4">
              <dt className="font-medium text-muted-foreground">Autres déclarations</dt>
              <dd>
                <SubjectFactList groups={leftovers} />
              </dd>
            </div>
          )}
        </dl>
        <ReviewNotes report={report} />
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

function availabilityLabel(value: string): string {
  if (value === "immediate") return "immédiate";
  return isIsoDate(value) ? `à partir du ${formatFrDate(value)}` : value;
}

function factFormat(kind: SubjectFacts["kind"], label: string): ((normalized: string) => string) | undefined {
  if (label === "Nom donné" || label === "Questions posées") return undefined;
  if (kind === "availability") return availabilityLabel;
  if (kind === "salary") return (value) => {
    const n = Number(value);
    return Number.isFinite(n) ? `${formatEur(n)} brut/h` : value;
  };
  if (kind === "experience" && label === "Expérience") {
    return (value) => (value === "aucune" ? "aucune expérience déclarée" : value);
  }
  return undefined;
}

function FactLine({ fact, format }: { fact: ReportFact; format?: (normalized: string) => string }) {
  return (
    <li className="leading-relaxed">
      {`«\u00a0${fact.raw}\u00a0»`}
      {fact.normalized && (
        <span className="ml-2 whitespace-nowrap rounded bg-accent px-1.5 py-0.5 text-xs text-accent-foreground">
          {format ? format(fact.normalized) : fact.normalized}
        </span>
      )}
    </li>
  );
}

function SubjectFactList({ groups, hideLabel }: { groups: SubjectFacts[]; hideLabel?: string }) {
  if (!groups.length) return null;
  return (
    <div className="space-y-2">
      {groups.map((group) => (
        <div key={group.label}>
          {group.label !== hideLabel && (
            <p className="text-xs font-medium text-muted-foreground">{group.label}</p>
          )}
          <ul className={cn("space-y-1", group.label !== hideLabel && "mt-1")}>
            {group.items.map((fact, i) => (
              <FactLine key={i} fact={fact} format={factFormat(group.kind, group.label)} />
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

const NOT_COLLECTED_LABELS: Record<string, string> = {
  experience_sector: "Expérience",
  availability: "Disponibilité",
  shift_preference: "Créneau",
  salary_expectation: "Attente salariale",
};

function ReviewNotes({ report }: { report: InterviewReport }) {
  if (!report.points_to_review.length && !report.not_collected.length) return null;
  return (
    <div className="mt-4 space-y-3">
      {report.points_to_review.length > 0 && (
        <div className="rounded-xl border border-warning/30 bg-warning/10 p-4 text-sm">
          <p className="flex items-center gap-2 font-semibold text-warning">
            <AlertTriangleIcon className="size-4" /> À relire
          </p>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-foreground/85">
            {report.points_to_review.map((point) => (
              <li key={point}>{point}</li>
            ))}
          </ul>
        </div>
      )}
      {report.not_collected.length > 0 && (
        <p className="flex items-start gap-2 text-sm text-muted-foreground">
          <CircleDashedIcon className="mt-0.5 size-4 shrink-0" />
          Non recueilli : {report.not_collected.map((field) => NOT_COLLECTED_LABELS[field] ?? field).join(", ")}.
        </p>
      )}
    </div>
  );
}

export function DeclaredOnly({ report }: { report: InterviewReport }) {
  const groups = leftoverFacts([], report);
  if (!groups.length && !report.points_to_review.length && !report.not_collected.length) return null;
  return (
    <section>
      <h3 className="font-semibold">Déclarations du candidat</h3>
      {groups.length > 0 && (
        <div className="mt-2">
          <SubjectFactList groups={groups} />
        </div>
      )}
      <ReviewNotes report={report} />
    </section>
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
