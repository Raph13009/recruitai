"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { InfoIcon, Trash2Icon } from "lucide-react";
import { removeAttemptVideos } from "@/app/actions/recordings";
import { AnalysisView, DeclaredOnly, IncompleteView, type AnalysisProgress } from "@/components/recruiter/analysis-view";
import type { AttemptPane, AttemptReplay } from "@/components/recruiter/attempt-panes";
import { NotesCard, type NotesDraftProps } from "@/components/recruiter/notes-card";
import { ReplayPlayer, type Marker, type ReplayHandle } from "@/components/recruiter/replay-player";
import { TranscriptView } from "@/components/recruiter/report-view";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { contradictionsOf } from "@/lib/interview/contradictions";
import { AI_LIMITS_NOTICE, criterionLabel } from "@/lib/interview/criteria";
import type { InterviewReport } from "@/lib/interview/report";
import { leftoverFacts } from "@/lib/interview/subject-facts";
import { momentFor, type Moment, type ReplayState } from "@/lib/recording/moments";
import { cn } from "@/lib/utils";

/** The exact transcript normally starts the analysis before this delay. */
const ANALYSIS_DELAY_MS = 5 * 60_000;

const NO_VIDEO: Record<Exclude<ReplayState, "ready" | "none">, string> = {
  refused: "Le candidat n’a pas souhaité être enregistré",
  no_camera: "Caméra indisponible",
  processing: "Vidéo en préparation",
  deleted: "Vidéo expirée / supprimée conformément à la politique de conservation",
  failed: "La vidéo n’a pas pu être enregistrée",
};

export type ReviewedSession = { id: string; jobId: string; candidateEmail: string | null; inviteHref: string };

/** One finished attempt: analysis, notes, video, factual report, transcript. Each proof plays its moment. */
export function AttemptReview({
  session,
  pane,
  report,
  persona,
  notes,
}: {
  session: ReviewedSession;
  pane: AttemptPane;
  report: InterviewReport;
  persona: string;
  notes: NotesDraftProps;
}) {
  const player = useRef<ReplayHandle>(null);
  const { analysis, transcript, replay, review } = pane;
  const { progress, run } = useMissingAnalysis(session.id, pane);
  const attemptKey = { sessionId: session.id, attempt: pane.attempt };

  const moments = useMemo(
    () => new Map(transcript.map((turn) => [turn.id, momentFor(turn, replay.videos)])),
    [transcript, replay.videos],
  );
  const momentOf = useCallback((turnId: string) => moments.get(turnId) ?? null, [moments]);
  const onSeek = useCallback((moment: Moment) => player.current?.play(moment), []);

  const markers = useMemo((): Marker[] => {
    if (!analysis) return [];
    const items = [
      ...contradictionsOf(analysis).map((c) => ({ label: `Contradiction : ${c.statement}`, evidence: c.evidence })),
      ...analysis.key_points.map((p) => ({ label: p.label, evidence: p.evidence })),
      ...(analysis.criteria ?? []).map((c) => ({ label: criterionLabel(c.key), evidence: c.evidence })),
      ...(analysis.hard_questions ?? []).map((h) => ({ label: "Question exigeante", evidence: h.evidence })),
      ...analysis.to_check
        .filter((c) => c.kind !== "contradiction")
        .map((c) => ({ label: `À vérifier : ${c.statement}`, evidence: c.evidence })),
    ];
    // The same answer often proves several points: it gets one marker with all their names.
    const labels = new Map<string, Set<string>>();
    for (const { label, evidence } of items) {
      for (const { turn_id } of evidence) labels.set(turn_id, (labels.get(turn_id) ?? new Set()).add(label));
    }
    return [...labels]
      .flatMap(([id, names]) => {
        const moment = momentOf(id);
        return moment ? [{ ...moment, label: [...names].join(" · ") }] : [];
      })
      .sort((a, b) => a.seconds - b.seconds);
  }, [analysis, momentOf]);

  const showVideo = replay.state !== "none";
  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
      <div className={cn("min-w-0 space-y-6", !showVideo && "lg:col-span-2")}>
        {pane.incomplete ? (
          <>
            <IncompleteView inviteHref={session.inviteHref} candidateEmail={session.candidateEmail} />
            {(leftoverFacts([], report).length > 0 || report.points_to_review.length > 0 || report.not_collected.length > 0) && (
              <Card>
                <CardContent>
                  <DeclaredOnly report={report} />
                </CardContent>
              </Card>
            )}
          </>
        ) : (
          <AnalysisView
            analysis={analysis}
            progress={progress}
            onRetry={run}
            attemptKey={attemptKey}
            speech={pane.speech}
            review={review?.criteria}
            momentOf={momentOf}
            onSeek={onSeek}
            report={report}
          />
        )}
        <NotesCard attemptKey={attemptKey} review={review} {...notes} />
      </div>
      {showVideo && (
        <div className="min-w-0 lg:sticky lg:top-20 lg:row-span-2">
          <VideoCard sessionId={session.id} attempt={pane.attempt} replay={replay} markers={markers} player={player} />
        </div>
      )}
      <TranscriptView
        turns={transcript}
        persona={persona}
        momentOf={momentOf}
        onSeek={onSeek}
        className={showVideo ? "lg:col-start-1" : "lg:col-span-2"}
      />
      {analysis && (
        <p className="flex items-start gap-2 rounded-xl bg-muted/60 px-4 py-3 text-xs leading-relaxed text-muted-foreground lg:col-span-2">
          <InfoIcon className="mt-0.5 size-3.5 shrink-0" /> {AI_LIMITS_NOTICE}
        </p>
      )}
    </div>
  );
}

/** Starts the analysis once when nothing produced it in time, unless the interview is incomplete. */
function useMissingAnalysis(sessionId: string, pane: AttemptPane) {
  const router = useRouter();
  const [progress, setProgress] = useState<AnalysisProgress>("waiting");
  const started = useRef(false);
  const { attempt, endedAt } = pane;
  const missing = pane.analysis === null && !pane.incomplete;

  const run = useCallback(async () => {
    started.current = true;
    setProgress("running");
    const ok = await fetch(`/api/recruiter/sessions/${sessionId}/analysis`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ attempt }),
    }).then((res) => res.ok, () => false);
    if (ok) router.refresh();
    else setProgress("failed");
  }, [sessionId, attempt, router]);

  useEffect(() => {
    if (!missing || started.current || !endedAt) return;
    const wait = Math.max(0, Date.parse(endedAt) + ANALYSIS_DELAY_MS - Date.now());
    const timer = setTimeout(() => void run(), wait);
    return () => clearTimeout(timer);
  }, [missing, endedAt, run]);

  return { progress, run };
}

function VideoCard({
  sessionId,
  attempt,
  replay,
  markers,
  player,
}: {
  sessionId: string;
  attempt: number;
  replay: AttemptReplay;
  markers: Marker[];
  player: React.RefObject<ReplayHandle | null>;
}) {
  const { state, videos } = replay;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="display text-2xl font-semibold">Vidéo</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        {state === "ready" ? (
          <>
            <ReplayPlayer ref={player} videos={videos} markers={markers} />
            {replay.incomplete && <p className="text-muted-foreground">Vidéo incomplète</p>}
            <p className="text-muted-foreground">
              Vidéo disponible encore {replay.daysLeft} jour{replay.daysLeft > 1 ? "s" : ""}
            </p>
          </>
        ) : (
          state !== "none" && <p className="text-muted-foreground">{NO_VIDEO[state]}</p>
        )}
        {replay.deletable && <DeleteVideoButton sessionId={sessionId} attempt={attempt} />}
      </CardContent>
    </Card>
  );
}

function DeleteVideoButton({ sessionId, attempt }: { sessionId: string; attempt: number }) {
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button type="button" variant="outline" size="sm">
          <Trash2Icon /> Supprimer la vidéo
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Supprimer la vidéo ?</AlertDialogTitle>
          <AlertDialogDescription>
            La vidéo sera effacée définitivement. L’analyse, le compte rendu et la transcription restent disponibles.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Annuler</AlertDialogCancel>
          <form action={removeAttemptVideos}>
            <input type="hidden" name="session" value={sessionId} />
            <input type="hidden" name="attempt" value={attempt} />
            <AlertDialogAction type="submit" className="w-full bg-destructive text-destructive-foreground hover:bg-destructive/85">
              Supprimer
            </AlertDialogAction>
          </form>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
