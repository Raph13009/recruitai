"use client";

import { Loader2Icon, PlayIcon, RotateCcwIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatClock } from "@/lib/format";
import type { AnalysisEvidence, InterviewAnalysis } from "@/lib/interview/analysis";
import type { Moment } from "@/lib/recording/moments";

type SeekProps = {
  /** Where the video shows a turn, or null without a video. */
  momentOf: (turnId: string) => Moment | null;
  onSeek: (moment: Moment) => void;
};

export type AnalysisProgress = "waiting" | "running" | "failed";

/** What the candidate said, subject by subject, with the proof of each point. No score. */
export function AnalysisView({
  analysis,
  progress,
  onRetry,
  ...seek
}: SeekProps & { analysis: InterviewAnalysis | null; progress: AnalysisProgress; onRetry: () => void }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="display text-2xl font-semibold">Analyse de l’entretien</CardTitle>
        <CardDescription>
          Relevé automatique à partir de la transcription, avec les mots du candidat. Aucune note.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6 text-sm">
        {analysis ? (
          <AnalysisBody analysis={analysis} {...seek} />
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

function AnalysisBody({ analysis, ...seek }: SeekProps & { analysis: InterviewAnalysis }) {
  return (
    <>
      <section>
        <h3 className="font-semibold">Résumé</h3>
        <p className="mt-2 leading-relaxed">{analysis.summary.join(" ")}</p>
      </section>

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

      {analysis.to_check.length > 0 && (
        <section>
          <h3 className="font-semibold">À vérifier</h3>
          <ul className="mt-1 divide-y">
            {analysis.to_check.map((item, i) => (
              <li key={i} className="py-3">
                <Proof label="À vérifier" statement={item.statement} evidence={item.evidence} {...seek} />
              </li>
            ))}
          </ul>
        </section>
      )}

      {analysis.approximate_times && <p className="text-xs text-muted-foreground">Repères approximatifs</p>}
    </>
  );
}

function Proof({
  label,
  statement,
  evidence,
  momentOf,
  onSeek,
}: SeekProps & { label: string; statement: string | null; evidence: AnalysisEvidence[] }) {
  // Two quotes from the same turn are one moment.
  const moments = [...new Set(evidence.map((e) => e.turn_id))].map(momentOf).filter((m): m is Moment => m !== null);
  return (
    <div className="space-y-1">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <span className="leading-relaxed">{statement}</span>
        {moments.map((moment, i) => (
          <MomentButton key={i} label={label} moment={moment} number={moments.length > 1 ? i + 1 : null} onSeek={onSeek} />
        ))}
      </div>
      <p className="text-xs leading-relaxed text-muted-foreground">
        {evidence.map((e) => `«\u00a0${e.quote}\u00a0»`).join(" · ")}
      </p>
    </div>
  );
}

export function MomentButton({
  label,
  moment,
  number = null,
  onSeek,
}: {
  label: string;
  moment: Moment;
  number?: number | null;
  onSeek: (moment: Moment) => void;
}) {
  const time = formatClock(moment.seconds);
  return (
    <button
      type="button"
      onClick={() => onSeek(moment)}
      title={`Revoir à ${time}`}
      aria-label={`Revoir : ${label}${number ? `, moment ${number}` : ""}, ${time}`}
      className="inline-flex h-7 min-w-7 items-center justify-center gap-1 rounded-full bg-accent px-2 text-xs font-medium text-accent-foreground outline-none transition-colors hover:bg-primary hover:text-primary-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <PlayIcon className="size-3" />
      {number}
    </button>
  );
}
