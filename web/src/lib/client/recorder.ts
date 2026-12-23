import { postJson } from "@/lib/client/engine";
import { createResumedAudioContext } from "@/lib/client/media-unlock";
import { PieceUploader } from "@/lib/client/piece-uploader";
import { sessionApi } from "@/lib/client/session-api";

// The generic MP4 is last: Chrome can put VP9 in it, which some Safari versions cannot play.
const RECORDING_TYPES = [
  "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
  "video/webm;codecs=vp8,opus",
  "video/webm",
  "video/mp4",
];
const PIECE_MS = 5_000;
const VIDEO_BITS_PER_SECOND = 800_000;
const AUDIO_BITS_PER_SECOND = 64_000;

type StartedPart = { recording_id: string; urls: string[]; server_now: string };

export function pickRecordingType(isSupported: (type: string) => boolean): string | null {
  return RECORDING_TYPES.find(isSupported) ?? null;
}

/** Records the camera and both voices of a call, and uploads the video piece by piece. */
export class InterviewRecorder {
  private readonly micGain: GainNode;
  private readonly mix: MediaStreamAudioDestinationNode;
  private readonly media: MediaRecorder;
  private readonly stopped: Promise<void>;
  private voice: MediaStreamAudioSourceNode | null = null;
  private uploader: PieceUploader | null = null;
  private pieces = 0;
  private cut = false;
  private finishing: Promise<void> | null = null;
  private finishUrl = "";

  /**
   * Opens a recording part and starts to record. Gives null when it cannot, and never throws.
   * Stops `mic` at the end, so pass a clone. Leaves `camera` open.
   */
  static async start(opts: { token: string; camera: MediaStream; mic: MediaStream }): Promise<InterviewRecorder | null> {
    let context: AudioContext | null = null;
    let recorder: InterviewRecorder | null = null;
    try {
      const type = typeof MediaRecorder === "undefined" ? null : pickRecordingType((t) => MediaRecorder.isTypeSupported(t));
      if (!type) throw new Error("Enregistrement impossible dans ce navigateur.");
      context = await createResumedAudioContext();
      recorder = new InterviewRecorder(context, opts.camera, opts.mic, type);
      await recorder.open(opts.token, type.split(";")[0]);
      return recorder;
    } catch (err) {
      console.warn("[recorder] no recording", err);
      if (recorder) recorder.abandon();
      else {
        opts.mic.getTracks().forEach((t) => t.stop());
        void context?.close();
      }
      return null;
    }
  }

  private constructor(
    private readonly context: AudioContext,
    camera: MediaStream,
    private readonly mic: MediaStream,
    type: string,
  ) {
    this.mix = context.createMediaStreamDestination();
    this.micGain = context.createGain();
    context.createMediaStreamSource(mic).connect(this.micGain).connect(this.mix);

    this.media = new MediaRecorder(
      new MediaStream([...camera.getVideoTracks(), ...this.mix.stream.getAudioTracks()]),
      { mimeType: type, videoBitsPerSecond: VIDEO_BITS_PER_SECOND, audioBitsPerSecond: AUDIO_BITS_PER_SECOND },
    );
    this.stopped = new Promise((resolve) => {
      this.media.onstop = () => resolve();
    });
    this.media.onerror = () => {
      this.cut = true;
    };
  }

  /** Adds the interviewer's voice, in place of the previous one. */
  addVoice(stream: MediaStream): void {
    if (this.finishing || !stream.getAudioTracks().length) return;
    try {
      const source = this.context.createMediaStreamSource(stream);
      this.voice?.disconnect();
      source.connect(this.context.createGain()).connect(this.mix);
      this.voice = source;
    } catch (err) {
      console.warn("[recorder] interviewer's voice not recorded", err);
    }
  }

  setMicMuted(muted: boolean): void {
    this.micGain.gain.value = muted ? 0 : 1;
  }

  /** Stops the capture at once, then waits for the last uploads, up to the limit. */
  finish(timeoutMs: number): Promise<void> {
    this.finishing ??= this.close(timeoutMs);
    return this.finishing;
  }

  private async open(token: string, mime: string): Promise<void> {
    const asked = Date.now();
    const part = await postJson<StartedPart>(sessionApi(token, "recording"), { mime_type: mime });
    const answered = Date.now();
    const clockOffset = Date.parse(part.server_now) - (asked + answered) / 2;
    const url = sessionApi(token, `recording/${part.recording_id}`);
    this.finishUrl = `${url}/finish`;

    const uploader = new PieceUploader(part.urls, mime);
    this.uploader = uploader;
    this.media.ondataavailable = ({ data }) => {
      if (!data.size) return;
      uploader.add(data);
      if (++this.pieces === part.urls.length && this.media.state === "recording") {
        this.cut = true;
        this.media.stop();
      }
    };
    this.media.onstart = () => {
      const started_at = new Date(Date.now() + clockOffset).toISOString();
      void postJson(`${url}/begin`, { started_at }).catch(() => undefined);
    };
    window.addEventListener("pagehide", this.onPageHide);
    this.media.start(PIECE_MS);
  }

  private readonly onPageHide = () => {
    navigator.sendBeacon(
      this.finishUrl,
      new Blob([JSON.stringify({ incomplete: true })], { type: "application/json" }),
    );
  };

  private async close(timeoutMs: number): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    if (this.media.state !== "inactive") this.media.stop();
    await Promise.race([this.stopped, new Promise((r) => setTimeout(r, Math.min(timeoutMs, 3_000)))]);
    this.release();
    const sent = await this.uploader?.settle(Math.max(0, deadline - Date.now()));
    await postJson(this.finishUrl, { incomplete: this.cut || !sent?.complete }).catch(() => undefined);
    window.removeEventListener("pagehide", this.onPageHide);
  }

  /** Gives up before the first piece. */
  private abandon(): void {
    window.removeEventListener("pagehide", this.onPageHide);
    this.release();
    if (this.finishUrl) void postJson(this.finishUrl, { incomplete: true }).catch(() => undefined);
  }

  private release(): void {
    this.mic.getTracks().forEach((t) => t.stop());
    void this.context.close();
  }
}
