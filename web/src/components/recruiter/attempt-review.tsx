"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Trash2Icon } from "lucide-react";
import { removeAttemptVideos } from "@/app/actions/recordings";
import { AnalysisView, type AnalysisProgress } from "@/components/recruiter/analysis-view";
import type { AttemptPane, AttemptReplay } from "@/components/recruiter/attempt-panes";
import { ReplayPlayer, type Marker, type ReplayHandle } from "@/components/recruiter/replay-player";
import { ReportView, TranscriptView } from "@/components/recruiter/report-view";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { InterviewReport } from "@/lib/interview/report";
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

/** One finished attempt: analysis, video, factual report, transcript. Each proof plays its moment. */
export function AttemptReview({
  sessionId,
  pane,
  report,
  persona,
}: {
  sessionId: string;
  pane: AttemptPane;
  report: InterviewReport;
  persona: string;
}) {
  const player = useRef<ReplayHandle>(null);
  const { analysis, transcript, replay } = pane;
  const { progress, run } = useMissingAnalysis(sessionId, pane);

  const moments = useMemo(
    () => new Map(transcript.map((turn) => [turn.id, momentFor(turn, replay.videos)])),
    [transcript, replay.videos],
  );
  const momentOf = useCallback((turnId: string) => moments.get(turnId) ?? null, [moments]);
  const onSeek = useCallback((moment: Moment) => player.current?.play(moment), []);

  const markers = useMemo((): Marker[] => {
    const items = [
      ...(analysis?.key_points ?? []).map((p) => ({ label: p.label, evidence: p.evidence })),
      ...(analysis?.to_check ?? []).map((c) => ({ label: `À vérifier : ${c.statement}`, evidence: c.evidence })),
    ];
    return items
      .flatMap(({ label, evidence }) => [...new Set(evidence.map((e) => e.turn_id))].map((id) => ({ label, moment: momentOf(id) })))
      .flatMap(({ label, moment }) => (moment ? [{ ...moment, label }] : []))
      .sort((a, b) => a.seconds - b.seconds);
  }, [analysis, momentOf]);

  const showVideo = replay.state !== "none";
  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
      <div className={cn("min-w-0", !showVideo && "lg:col-span-2")}>
        <AnalysisView analysis={analysis} progress={progress} onRetry={run} momentOf={momentOf} onSeek={onSeek} />
      </div>
      {showVideo && (
        <div className="min-w-0 lg:sticky lg:top-20">
          <VideoCard sessionId={sessionId} attempt={pane.attempt} replay={replay} markers={markers} player={player} />
        </div>
      )}
      <ReportView report={report} />
      <TranscriptView turns={transcript} persona={persona} momentOf={momentOf} onSeek={onSeek} />
    </div>
  );
}

/** Starts the analysis once when nothing produced it in time. */
function useMissingAnalysis(sessionId: string, pane: AttemptPane) {
  const router = useRouter();
  const [progress, setProgress] = useState<AnalysisProgress>("waiting");
  const started = useRef(false);
  const { attempt, endedAt } = pane;
  const missing = pane.analysis === null;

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
