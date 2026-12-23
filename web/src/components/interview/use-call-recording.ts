"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { InterviewRecorder } from "@/lib/client/recorder";

const UPLOAD_LIMIT_MS = 30_000;
/** The request that closes the part comes after the uploads. */
const CLOSING_LIMIT_MS = UPLOAD_LIMIT_MS + 5_000;

type Run = { recorder: InterviewRecorder | null; starting: Promise<InterviewRecorder | null> };

/** Recording of the candidate's call. A reconnection makes a new part. */
export function useCallRecording(token: string) {
  const [active, setActive] = useState(false);
  const run = useRef<Run | null>(null);
  const sending = useRef<Promise<unknown> | null>(null);
  const voice = useRef<MediaStream | null>(null);
  const muted = useRef(false);

  /** Stops the capture at once. Resolves when the video is sent or the limit is over, null without a recording. */
  const stop = useCallback((): Promise<unknown> | null => {
    const current = run.current;
    run.current = null;
    setActive(false);
    if (current) {
      const finished = current.recorder
        ? current.recorder.finish(UPLOAD_LIMIT_MS)
        : current.starting.then((recorder) => recorder?.finish(UPLOAD_LIMIT_MS));
      sending.current = Promise.race([
        Promise.all([sending.current, finished]),
        new Promise((resolve) => setTimeout(resolve, CLOSING_LIMIT_MS)),
      ]);
    }
    return sending.current;
  }, []);

  /** Takes over `mic`. The interview goes on when the recording cannot start. */
  const start = useCallback((camera: MediaStream, mic: MediaStream) => {
    void stop();
    const started: Run = { recorder: null, starting: InterviewRecorder.start({ token, camera, mic }) };
    run.current = started;
    void started.starting.then((recorder) => {
      if (!recorder || run.current !== started) return;
      started.recorder = recorder;
      recorder.setMicMuted(muted.current);
      if (voice.current) recorder.addVoice(voice.current);
      setActive(true);
    });
  }, [token, stop]);

  const setVoice = useCallback((stream: MediaStream) => {
    voice.current = stream;
    run.current?.recorder?.addVoice(stream);
  }, []);

  const setMuted = useCallback((next: boolean) => {
    muted.current = next;
    run.current?.recorder?.setMicMuted(next);
  }, []);

  return useMemo(() => ({ active, start, stop, setVoice, setMuted }), [active, start, stop, setVoice, setMuted]);
}
