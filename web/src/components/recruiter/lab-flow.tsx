"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { FlaskConicalIcon, Loader2Icon, MicIcon } from "lucide-react";
import { CallRoom, type CallPhase, type Caption } from "@/components/interview/call-room";
import { useCamera, useMicCheck } from "@/components/interview/devices";
import { SelfView } from "@/components/interview/self-view";
import { Button } from "@/components/ui/button";
import type { EngineHandlers, InterviewEngine } from "@/lib/client/engine";
import { startInterview } from "@/lib/client/start-interview";
import type { EndReason } from "@/lib/db/types";
import { EMPTY_PROGRESS, type InterviewProgress } from "@/lib/interview/progress";
import { LAB_SESSION_TOKEN } from "@/lib/lab/config";

const CAPTION_LINGER_MS = 7000;

export type LabRunPayload = {
  persona: string;
  jobTitle: string;
  wantVideo: boolean;
  stackLabel: string;
};

/** Ephemeral Lab call — no brief, no DB, back to /recruiter/lab when done. */
export function LabFlow({ payload }: { payload: LabRunPayload }) {
  const [step, setStep] = useState<"lobby" | "call" | "done">("lobby");
  const [phase, setPhase] = useState<CallPhase>("connecting");
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [callError, setCallError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [videoActive, setVideoActive] = useState(false);
  const [agentSpeaking, setAgentSpeaking] = useState(false);
  const [candidateSpeaking, setCandidateSpeaking] = useState(false);
  const [micMuted, setMicMuted] = useState(false);
  const [caption, setCaption] = useState<Caption | null>(null);
  const [progress, setProgress] = useState<InterviewProgress>(EMPTY_PROGRESS);
  const [startedAt, setStartedAt] = useState<number | null>(null);

  const videoRef = useRef<HTMLVideoElement>(null);
  const engineRef = useRef<InterviewEngine | null>(null);
  const endingRef = useRef(false);
  const everLiveRef = useRef(false);
  const micMutedRef = useRef(false);
  const captionTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const mic = useMicCheck();
  const camera = useCamera();
  const stopCamera = camera.stop;
  const takeMicStream = mic.takeStream;
  const enableMic = mic.enable;

  const showCaption = useCallback((next: Caption) => {
    setCaption(next);
    if (captionTimer.current) clearTimeout(captionTimer.current);
    captionTimer.current = setTimeout(() => setCaption(null), CAPTION_LINGER_MS);
  }, []);

  const end = useCallback(
    async (_reason: EndReason) => {
      if (endingRef.current) return;
      endingRef.current = true;
      const engine = engineRef.current;
      engineRef.current = null;
      engine?.close();
      await engine?.settle().catch(() => undefined);
      stopCamera();
      setStep("done");
    },
    [stopCamera],
  );

  const join = useCallback(
    (micStream: MediaStream | null) => {
      if (endingRef.current) return;
      const attempt = { failed: false };
      setJoinError(null);
      setCallError(null);
      setNotice(null);
      setJoining(true);
      setPhase("connecting");
      setStep("call");

      const fail = (message: string) => {
        attempt.failed = true;
        engineRef.current?.close();
        engineRef.current = null;
        micStream?.getTracks().forEach((t) => t.stop());
        setJoining(false);
        setAgentSpeaking(false);
        setCandidateSpeaking(false);
        setVideoActive(false);
        if (everLiveRef.current) {
          setCallError(message);
          setPhase("error");
        } else {
          setJoinError(message);
          setStep("lobby");
        }
      };

      const handlers: EngineHandlers = {
        onCaption: (role, text) => showCaption({ role, text }),
        onTurn: (role, text) => showCaption({ role, text }),
        onProgress: setProgress,
        onAgentSpeaking: setAgentSpeaking,
        onCandidateSpeaking: setCandidateSpeaking,
        onVideo: setVideoActive,
        onNotice: setNotice,
        onEnded: () => void end("completed"),
        onError: fail,
      };

      startInterview({
        token: LAB_SESSION_TOKEN,
        wantVideo: payload.wantVideo,
        video: videoRef.current,
        micEnabled: true,
        micStream,
        handlers,
      })
        .then(({ engine, needsClick }) => {
          if (attempt.failed || endingRef.current) {
            engine.close();
            return;
          }
          engineRef.current = engine;
          void engine.setMicMuted(micMutedRef.current);
          everLiveRef.current = true;
          setStartedAt((t) => t ?? Date.now());
          setJoining(false);
          setPhase(needsClick ? "ready" : "live");
        })
        .catch((err: unknown) => {
          if (!attempt.failed) fail(err instanceof Error ? err.message : "Connexion impossible.");
        });
    },
    [payload.wantVideo, end, showCaption],
  );

  const joinFromLobby = useCallback(() => {
    micMutedRef.current = false;
    setMicMuted(false);
    if (mic.state === "ready") {
      join(takeMicStream());
      return;
    }
    setJoining(true);
    setJoinError(null);
    void enableMic().then((ok) => {
      if (!ok) {
        setJoining(false);
        setJoinError("Autorisez le micro dans la barre d’adresse, puis réessayez.");
        return;
      }
      join(takeMicStream());
    });
  }, [join, takeMicStream, enableMic, mic.state]);

  const toggleMic = useCallback(() => {
    const next = !micMutedRef.current;
    micMutedRef.current = next;
    setMicMuted(next);
    void engineRef.current?.setMicMuted(next).then((applied) => {
      if (applied || micMutedRef.current !== next) return;
      micMutedRef.current = true;
      setMicMuted(true);
    });
  }, []);

  const startSpeaking = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    void engine.unlock().then((audible) => {
      engine.begin();
      setPhase("live");
      if (!audible) setNotice("Le son semble bloqué : vérifiez le volume.");
    });
  }, []);

  const sendText = useCallback((text: string) => engineRef.current?.sendText(text), []);
  const getAgentLevel = useCallback(() => engineRef.current?.agentLevel() ?? 0, []);
  const dismissNotice = useCallback(() => setNotice(null), []);
  const leave = useCallback(() => void end("left"), [end]);

  const retry = useCallback(() => {
    endingRef.current = false;
    everLiveRef.current = false;
    setPhase("connecting");
    setJoinError(null);
    setCallError(null);
    setNotice(null);
    setVideoActive(false);
    setAgentSpeaking(false);
    setCandidateSpeaking(false);
    setMicMuted(false);
    micMutedRef.current = false;
    setCaption(null);
    setProgress(EMPTY_PROGRESS);
    setStartedAt(null);
    setStep("lobby");
  }, []);

  useEffect(
    () => () => {
      engineRef.current?.close();
      if (captionTimer.current) clearTimeout(captionTimer.current);
    },
    [],
  );

  if (step === "done") {
    return (
      <div className="mx-auto flex min-h-svh max-w-lg flex-col items-center justify-center gap-4 px-4 text-center">
        <FlaskConicalIcon className="size-8 text-primary" />
        <h1 className="display text-2xl font-semibold">Test Lab terminé</h1>
        <p className="text-sm text-muted-foreground">Rien n’a été sauvegardé. Tu peux relancer un autre combo.</p>
        <Button asChild>
          <Link href="/recruiter/lab">Retour au Lab</Link>
        </Button>
      </div>
    );
  }

  return (
    <div>
      {step === "lobby" && (
        <div className="mx-auto flex min-h-svh max-w-2xl flex-col justify-center gap-6 px-4 py-8">
          <div className="rounded-xl bg-muted/50 px-4 py-3 text-sm">
            <p className="font-medium">Lab · {payload.stackLabel}</p>
            <p className="text-muted-foreground">
              Intervieweur : <strong>{payload.persona}</strong> · {payload.jobTitle} · aucune sauvegarde
            </p>
          </div>
          <div className="dark relative aspect-video overflow-hidden rounded-2xl bg-background ring-1 ring-black/10">
            <SelfView stream={camera.stream} muted={mic.state !== "ready"} speaking={false} badges={false} className="size-full rounded-none ring-0" />
          </div>
          {joinError && <p className="text-sm text-destructive">{joinError}</p>}
          <div className="flex flex-wrap gap-3">
            <Button type="button" variant="outline" onClick={() => void enableMic()}>
              <MicIcon /> {mic.state === "ready" ? "Micro OK" : "Activer le micro"}
            </Button>
            <Button type="button" onClick={joinFromLobby} disabled={joining}>
              {joining ? <Loader2Icon className="animate-spin" /> : null}
              Démarrer le test
            </Button>
            <Button type="button" variant="ghost" asChild>
              <Link href="/recruiter/lab">Annuler</Link>
            </Button>
          </div>
        </div>
      )}

      <CallRoom
        visible={step === "call"}
        phase={phase}
        persona={payload.persona}
        agency="Lab RecruitAI"
        logoUrl={null}
        jobTitle={payload.jobTitle}
        demo={false}
        videoRef={videoRef}
        videoActive={videoActive}
        agentSpeaking={agentSpeaking}
        candidateSpeaking={candidateSpeaking}
        getAgentLevel={getAgentLevel}
        caption={caption}
        progress={progress}
        notice={notice}
        error={callError}
        startedAt={startedAt}
        micMuted={micMuted}
        typedReplies={false}
        cameraStream={camera.stream}
        onToggleMic={toggleMic}
        onToggleCamera={() => void camera.toggle()}
        onSendText={sendText}
        onDismissNotice={dismissNotice}
        onStartSpeaking={startSpeaking}
        onRetry={retry}
        onLeave={leave}
      />
    </div>
  );
}
