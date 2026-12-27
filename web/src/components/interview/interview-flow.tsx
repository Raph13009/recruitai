"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CheckIcon, Loader2Icon } from "lucide-react";
import { AgencyBrandHeader } from "@/components/interview/agency-brand-header";
import { InterviewBrief } from "@/components/interview/brief";
import { CallRoom, type CallPhase } from "@/components/interview/call-room";
import { useCamera, useMicCheck } from "@/components/interview/devices";
import { Lobby } from "@/components/interview/lobby";
import { useCallRecording } from "@/components/interview/use-call-recording";
import { AgencyBanner } from "@/components/recruiter/agency-banner";
import { Button } from "@/components/ui/button";
import { accentVars } from "@/lib/branding";
import { postJson, type EngineHandlers, type InterviewEngine, type Role } from "@/lib/client/engine";
import { startInterview } from "@/lib/client/start-interview";
import type { CandidateSessionPayload, EndReason } from "@/lib/db/types";
import { askedToLeave } from "@/lib/interview/incomplete";
import { EMPTY_PROGRESS, type InterviewProgress } from "@/lib/interview/progress";
import { ofName } from "@/lib/interview/prompt";

type Step = "brief" | "lobby" | "call" | "done";

/** The candidate's whole journey on an interview link: waiting room, video call, goodbye. */
export function InterviewFlow({ payload }: { payload: CandidateSessionPayload }) {
  const { token, experience, branding } = payload;
  const maxAttempts = payload.max_attempts ?? 1;
  const [attemptsUsed, setAttemptsUsed] = useState(payload.attempts_used ?? 0);
  const openedExhausted =
    payload.status === "completed" && (payload.attempts_used ?? 0) >= maxAttempts;

  const [step, setStep] = useState<Step>(openedExhausted ? "done" : "brief");
  const [phase, setPhase] = useState<CallPhase>("connecting");
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [callError, setCallError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [videoActive, setVideoActive] = useState(false);
  const [agentSpeaking, setAgentSpeaking] = useState(false);
  const [candidateSpeaking, setCandidateSpeaking] = useState(false);
  const [micMuted, setMicMuted] = useState(false);
  const [progress, setProgress] = useState<InterviewProgress>(EMPTY_PROGRESS);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [endReason, setEndReason] = useState<EndReason | null>(null);
  /** True once the candidate accepts recording on the camera page. */
  const [consent, setConsent] = useState(false);
  const [declined, setDeclined] = useState(false);
  const [sendingVideo, setSendingVideo] = useState(false);

  const videoRef = useRef<HTMLVideoElement>(null);
  const engineRef = useRef<InterviewEngine | null>(null);
  const endingRef = useRef(false);
  const everLiveRef = useRef(false);
  const micMutedRef = useRef(false);
  /** What was said in this attempt, to know who ended the call. */
  const saidRef = useRef<{ role: Role; text: string }[]>([]);

  const mic = useMicCheck();
  const { active: recording, start: startRecording, stop: stopRecording, setVoice, setMuted } = useCallRecording(token);
  const camera = useCamera(recording);
  const cameraStream = camera.stream;
  const heldCamera = camera.held;
  const startCamera = camera.start;
  const stopCamera = camera.stop;
  const takeMicStream = mic.takeStream;
  const enableMic = mic.enable;

  const end = useCallback(
    async (reason: EndReason) => {
      if (endingRef.current) return;
      endingRef.current = true;
      const engine = engineRef.current;
      engineRef.current = null;
      const mode = engine?.video ? "avatar" : "audio";
      const videoSent = stopRecording();
      engine?.close();
      await engine?.settle().catch(() => undefined);
      await postJson(`/api/sessions/${token}/complete`, { reason, mode }).catch(() => undefined);
      stopCamera();
      setAttemptsUsed((n) => Math.min(maxAttempts, n + 1));
      setEndReason(reason);
      setSendingVideo(videoSent !== null);
      setStep("done");
      await videoSent;
      setSendingVideo(false);
    },
    [token, stopCamera, stopRecording, maxAttempts],
  );

  const retry = useCallback(() => {
    endingRef.current = false;
    everLiveRef.current = false;
    saidRef.current = [];
    setEndReason(null);
    setPhase("connecting");
    setJoinError(null);
    setCallError(null);
    setNotice(null);
    setVideoActive(false);
    setAgentSpeaking(false);
    setCandidateSpeaking(false);
    setMicMuted(false);
    micMutedRef.current = false;
    setMuted(false);
    setConsent(false);
    setDeclined(false);
    setProgress(EMPTY_PROGRESS);
    setStartedAt(null);
    setStep("brief");
  }, [setMuted]);

  const answerBrief = useCallback(() => {
    void startCamera();
    setStep("lobby");
  }, [startCamera]);

  /** Must run straight from a click: browsers only let audio and video start on a user gesture. */
  const join = useCallback(
    (micStream: MediaStream | null, recorded = consent) => {
      if (endingRef.current) return;
      const attempt = { failed: false };
      // The engine owns `micStream` and can stop it, so the recording has its own copy.
      const toRecord = recorded && heldCamera && micStream ? { camera: heldCamera, mic: micStream.clone() } : null;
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
        toRecord?.mic.getTracks().forEach((t) => t.stop());
        void stopRecording();
        setJoining(false);
        setAgentSpeaking(false);
        setCandidateSpeaking(false);
        setVideoActive(false);
        if (everLiveRef.current) {
          setCallError(message);
          setPhase("error");
        } else {
          // Never connected: back to the waiting room with the reason.
          setJoinError(message);
          setStep("lobby");
        }
      };

      const handlers: EngineHandlers = {
        onCaption: () => undefined,
        onTurn: (role, text) => void saidRef.current.push({ role, text }),
        onProgress: setProgress,
        onAgentSpeaking: setAgentSpeaking,
        onCandidateSpeaking: setCandidateSpeaking,
        onVideo: setVideoActive,
        onVoiceStream: setVoice,
        onNotice: setNotice,
        onEnded: () => void end(askedToLeave(saidRef.current) ? "left" : "completed"),
        onError: fail,
      };

      startInterview({
        token,
        wantVideo: experience.video,
        video: videoRef.current,
        micEnabled: true,
        micStream,
        recording: payload.recording_available ? { accepted: recorded, camera: toRecord !== null } : undefined,
        handlers,
      })
        .then(({ engine, needsClick }) => {
          if (attempt.failed || endingRef.current) {
            engine.close();
            toRecord?.mic.getTracks().forEach((t) => t.stop());
            return;
          }
          if (toRecord) startRecording(toRecord.camera, toRecord.mic);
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
    [token, experience.video, end, consent, heldCamera, startRecording, stopRecording, setVoice, payload.recording_available],
  );

  /**
   * From the waiting room. Mic permission is requested inside this click when needed so iOS
   * keeps the user gesture for getUserMedia + audio unlock.
   */
  const joinFromLobby = useCallback((recorded = false) => {
    micMutedRef.current = false;
    setMicMuted(false);
    setMuted(false);
    // Mic already open: stay synchronous so AudioContext/TTS unlock stay in the gesture.
    if (mic.state === "ready") {
      join(takeMicStream(), recorded);
      return;
    }
    setJoining(true);
    setJoinError(null);
    void enableMic().then((ok) => {
      if (!ok) {
        setJoining(false);
        setJoinError("Autorisez le micro dans la barre d’adresse du navigateur, puis réessayez.");
        return;
      }
      join(takeMicStream(), recorded);
    });
  }, [join, takeMicStream, enableMic, mic.state, setMuted]);

  const acceptRecording = useCallback(() => {
    if (!heldCamera) {
      setJoinError("Activez la caméra pour continuer : l’entretien est enregistré.");
      return;
    }
    setConsent(true);
    setJoinError(null);
    joinFromLobby(true);
  }, [heldCamera, joinFromLobby]);

  const declineRecording = useCallback(() => {
    setDeclined(true);
    setConsent(false);
    setJoinError(null);
  }, []);

  /** After a cut. A recorded call needs the microphone here, to record it again. */
  const rejoin = useCallback(() => {
    if (consent) void enableMic().then(() => join(takeMicStream(), true));
    else join(null, false);
  }, [consent, enableMic, join, takeMicStream]);

  const toggleMic = useCallback(() => {
    const next = !micMutedRef.current;
    micMutedRef.current = next;
    setMicMuted(next);
    setMuted(next);
    void engineRef.current?.setMicMuted(next).then((applied) => {
      if (applied || micMutedRef.current !== next) return;
      // The mic could not be opened: show it as off again.
      micMutedRef.current = true;
      setMicMuted(true);
      setMuted(true);
    });
  }, [setMuted]);

  /** The browser blocked the sound at first: this click lets the interviewer speak. */
  const startSpeaking = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    void engine.unlock().then((audible) => {
      engine.begin();
      setPhase("live");
      if (!audible) setNotice("Le son semble bloqué : vérifiez le volume et que le son est autorisé pour ce site.");
    });
  }, []);

  const getAgentLevel = useCallback(() => engineRef.current?.agentLevel() ?? 0, []);
  const dismissNotice = useCallback(() => setNotice(null), []);
  const leave = useCallback(() => void end("left"), [end]);

  useEffect(
    () => () => {
      engineRef.current?.close();
      void stopRecording();
    },
    [stopRecording],
  );

  const finished = step === "done";

  // The agency's accent recolours the buttons, focus rings and highlights of the whole journey.
  const accent = accentVars(branding.accent_color) as React.CSSProperties;

  return (
    <div style={accent}>
      {step !== "call" && step !== "brief" && (
        <header className="flex items-center px-4 py-4 sm:px-6">
          {/* Clickable only when finished: leaving mid-interview would end the session by mistake. */}
          <AgencyBrandHeader name={payload.agency} logoUrl={branding.logo_url} href={finished ? "/" : null} />
        </header>
      )}

      {step === "brief" && <InterviewBrief payload={payload} onContinue={answerBrief} />}

      {step === "lobby" && (
        <Lobby
          payload={payload}
          mic={mic}
          camera={camera}
          recordingRequired={payload.recording_available}
          declined={declined}
          joining={joining}
          error={joinError}
          onJoin={() => joinFromLobby(false)}
          onAcceptRecording={acceptRecording}
          onDeclineRecording={declineRecording}
        />
      )}

      {finished && sendingVideo && <SendingVideo />}

      {finished && !sendingVideo && (
        <Goodbye
          agency={payload.agency}
          bannerUrl={branding.banner_url}
          reason={openedExhausted && !endReason ? "already" : (endReason ?? "completed")}
          attemptsLeft={Math.max(0, maxAttempts - attemptsUsed)}
          onRetry={retry}
        />
      )}

      {!finished && (
        <CallRoom
          visible={step === "call"}
          phase={phase}
          persona={experience.persona_name}
          agency={payload.agency}
          logoUrl={branding.logo_url}
          jobTitle={payload.job.title}
          videoRef={videoRef}
          videoActive={videoActive}
          agentSpeaking={agentSpeaking}
          candidateSpeaking={candidateSpeaking}
          getAgentLevel={getAgentLevel}
          progress={progress}
          notice={notice}
          error={callError}
          startedAt={startedAt}
          micMuted={micMuted}
          recording={recording}
          cameraStream={cameraStream}
          cameraRequesting={camera.requesting}
          onToggleMic={toggleMic}
          onToggleCamera={camera.toggle}
          onDismissNotice={dismissNotice}
          onStartSpeaking={startSpeaking}
          onRetry={rejoin}
          onLeave={leave}
        />
      )}
    </div>
  );
}

function SendingVideo() {
  return (
    <section
      role="status"
      className="mx-auto flex min-h-[calc(100svh-4.5rem)] w-full max-w-xl flex-col items-center justify-center px-6 pb-16 text-center"
    >
      <Loader2Icon className="size-8 animate-spin text-primary" />
      <h1 className="display mt-6 text-3xl font-semibold">Envoi de la vidéo…</h1>
      <p className="mt-4 text-muted-foreground">
        L’entretien est terminé. Gardez cette page ouverte quelques secondes.
      </p>
    </section>
  );
}

function Goodbye({
  agency,
  bannerUrl,
  reason,
  attemptsLeft,
  onRetry,
}: {
  agency: string;
  bannerUrl: string | null;
  reason: EndReason | "already";
  attemptsLeft: number;
  onRetry: () => void;
}) {
  const title =
    reason === "already"
      ? "Cet entretien est déjà terminé."
      : reason === "left"
        ? "Vous avez quitté l’entretien."
        : "Merci, l’entretien est terminé.";
  return (
    <section className="mx-auto flex min-h-[calc(100svh-4.5rem)] w-full max-w-xl flex-col items-center justify-center px-6 pb-16 text-center motion-safe:animate-rise">
      <AgencyBanner url={bannerUrl} className="mb-8 rounded-2xl md:h-28" />
      <span className="grid size-14 place-items-center rounded-full bg-accent text-accent-foreground">
        <CheckIcon className="size-6" />
      </span>
      <h1 className="display mt-6 text-3xl font-semibold sm:text-4xl">{title}</h1>
      <p className="mx-auto mt-4 max-w-md text-muted-foreground">
        Une personne {ofName(agency).replace("'", "’")} lit le compte rendu et revient vers vous.
      </p>
      {attemptsLeft > 0 && reason !== "already" ? (
        <div className="mt-8 flex flex-col items-center gap-3">
          <p className="text-sm text-muted-foreground">
            Il vous reste {attemptsLeft} tentative{attemptsLeft > 1 ? "s" : ""}.
          </p>
          <Button type="button" onClick={onRetry}>
            Refaire un entretien
          </Button>
        </div>
      ) : (
        <p className="mt-6 text-sm text-muted-foreground">
          Vous pouvez fermer cette page, ou cliquer sur le logo pour revenir à l’accueil.
        </p>
      )}
    </section>
  );
}
