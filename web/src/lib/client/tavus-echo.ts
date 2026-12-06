import type { AudioSink } from "@/lib/client/audio";
import { base64ToBytes, bytesToBase64 } from "@/lib/client/audio";

export type TavusEchoInfo = {
  provider: "tavus";
  mode: "echo";
  conversation_id: string;
  conversation_url: string;
  face_id: string;
  max_call_duration: number;
};

type DailyCall = {
  join: (opts: { url: string; startVideoOff?: boolean; startAudioOff?: boolean }) => Promise<unknown>;
  leave: () => Promise<unknown>;
  destroy: () => void;
  setLocalAudio: (on: boolean) => void;
  setLocalVideo: (on: boolean) => void;
  sendAppMessage: (msg: unknown) => void;
  on: (event: string, handler: (...args: unknown[]) => void) => void;
  participants: () => Record<string, DailyParticipant>;
};

type DailyParticipant = {
  local?: boolean;
  tracks?: {
    video?: { persistentTrack?: MediaStreamTrack | null };
    audio?: { persistentTrack?: MediaStreamTrack | null };
  };
};

/** PCM16 mono @ 24 kHz — matches Realtime output / conversation.echo. */
const ECHO_SAMPLE_RATE = 24_000;
/** Fallback lag if Daily analyser is not ready yet. */
const ECHO_PIPELINE_MS = 800;
/** Keep mic closed briefly after Daily remote audio goes quiet. */
const REMOTE_SILENCE_HANG_MS = 450;
/** Time-domain RMS (0–1) above which Daily remote audio counts as speaking. */
const REMOTE_RMS_THRESHOLD = 0.025;

/**
 * Tavus Echo avatar sink for OpenAI / ElevenLabs Realtime:
 * - Model owns mic + brain + TTS (PCM16 24 kHz)
 * - We forward agent audio as conversation.echo (lip-sync on Tavus)
 * - Daily plays video + audio together so lips stay calibrated
 * - isPlaying = PCM timeline OR live Daily remote level (mic stays closed while avatar speaks)
 */
export class TavusEchoAvatar implements AudioSink {
  private call: DailyCall | null = null;
  private closing = false;
  private echoing = false;
  private levelValue = 0;
  private queue: Uint8Array[] = [];
  private flushTimer: ReturnType<typeof setTimeout> | null = null;
  private inferenceId = crypto.randomUUID();
  private conversationId = "";
  private timelineStart = 0;
  private timelineSamples = 0;
  private playUntil = 0;
  private mediaKey = "";
  private audioCtx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private remoteSource: MediaStreamAudioSourceNode | null = null;
  private remoteTrackId = "";
  private remoteLoudUntil = 0;
  private readonly tdBuf = new Uint8Array(512);

  constructor(
    private readonly videoEl: HTMLVideoElement,
    private readonly onDisconnected: () => void,
  ) {}

  get isPlaying(): boolean {
    this.sampleRemoteAudio();
    const now = performance.now();
    return (
      this.echoing ||
      this.queue.length > 0 ||
      now < this.playUntil ||
      now < this.remoteLoudUntil
    );
  }

  level(): number {
    return this.isPlaying ? Math.max(this.levelValue, 0.35) : this.levelValue;
  }

  async connect(info: TavusEchoInfo): Promise<void> {
    this.conversationId = info.conversation_id;
    this.videoEl.muted = false;
    const Daily = (await import("@daily-co/daily-js")).default;
    const call = Daily.createCallObject({
      subscribeToTracksAutomatically: true,
      audioSource: false,
      videoSource: false,
    }) as unknown as DailyCall;
    this.call = call;

    call.on("joined-meeting", () => this.attachRemoteMedia());
    call.on("participant-updated", () => this.attachRemoteMedia());
    call.on("track-started", () => this.attachRemoteMedia());
    call.on("left-meeting", () => {
      if (!this.closing) this.onDisconnected();
    });

    await call.join({
      url: info.conversation_url,
      startVideoOff: true,
      startAudioOff: true,
    });
    call.setLocalAudio(false);
    call.setLocalVideo(false);
  }

  /** PCM16 base64 chunk from Realtime (24 kHz). */
  enqueue(pcm16Base64: string) {
    if (this.closing || !this.call) return;
    const bytes = base64ToBytes(pcm16Base64);
    if (!bytes.length) return;
    const samples = Math.floor(bytes.length / 2);
    if (!this.echoing && performance.now() >= this.playUntil && performance.now() >= this.remoteLoudUntil) {
      this.timelineStart = performance.now();
      this.timelineSamples = 0;
    } else if (!this.echoing && this.timelineSamples === 0) {
      this.timelineStart = performance.now();
    }
    this.queue.push(bytes);
    this.timelineSamples += samples;
    this.echoing = true;
    this.levelValue = 0.45;
    this.recomputePlayUntil();
    if (this.flushTimer) clearTimeout(this.flushTimer);
    this.flushTimer = setTimeout(() => this.flushAudio(false), 120);
  }

  endTurn() {
    this.flushAudio(true);
    this.echoing = false;
    this.levelValue = 0.05;
    this.recomputePlayUntil();
    this.inferenceId = crypto.randomUUID();
  }

  interrupt() {
    if (this.flushTimer) clearTimeout(this.flushTimer);
    this.queue = [];
    this.timelineStart = 0;
    this.timelineSamples = 0;
    this.playUntil = 0;
    this.remoteLoudUntil = 0;
    this.echoing = false;
    this.levelValue = 0;
    this.call?.sendAppMessage({
      message_type: "conversation",
      event_type: "conversation.interrupt",
      conversation_id: this.conversationId,
      properties: {},
    });
    this.inferenceId = crypto.randomUUID();
  }

  setListening(_listening: boolean) {
    /* Echo mode has no attentive pose API equivalent to LiveAvatar. */
  }

  async unlock(): Promise<boolean> {
    try {
      if (this.audioCtx?.state === "suspended") await this.audioCtx.resume();
      await this.videoEl.play();
      return true;
    } catch {
      return false;
    }
  }

  close() {
    void this.stop();
  }

  async stop(): Promise<void> {
    if (this.closing) return;
    this.closing = true;
    if (this.flushTimer) clearTimeout(this.flushTimer);
    this.queue = [];
    this.timelineStart = 0;
    this.timelineSamples = 0;
    this.playUntil = 0;
    this.remoteLoudUntil = 0;
    this.teardownRemoteTap();
    try {
      await this.call?.leave();
      this.call?.destroy();
    } catch {
      /* ignore */
    }
    this.call = null;
    this.videoEl.srcObject = null;
    try {
      await this.audioCtx?.close();
    } catch {
      /* ignore */
    }
    this.audioCtx = null;
  }

  private recomputePlayUntil() {
    if (!this.timelineStart || this.timelineSamples <= 0) return;
    this.playUntil =
      this.timelineStart + ECHO_PIPELINE_MS + (this.timelineSamples / ECHO_SAMPLE_RATE) * 1000;
  }

  private flushAudio(done: boolean) {
    if (!this.call || (!this.queue.length && !done)) return;
    const total = this.queue.reduce((n, c) => n + c.length, 0);
    const merged = new Uint8Array(total);
    let offset = 0;
    for (const chunk of this.queue) {
      merged.set(chunk, offset);
      offset += chunk.length;
    }
    this.queue = [];
    if (!merged.length && !done) return;

    this.call.sendAppMessage({
      message_type: "conversation",
      event_type: "conversation.echo",
      conversation_id: this.conversationId,
      properties: {
        modality: "audio",
        audio: bytesToBase64(merged),
        sample_rate: ECHO_SAMPLE_RATE,
        inference_id: this.inferenceId,
        done: done ? "true" : "false",
      },
    });
  }

  private attachRemoteMedia() {
    if (!this.call) return;
    const parts = Object.values(this.call.participants());
    const remote = parts.find((p) => !p.local);
    const vTrack = remote?.tracks?.video?.persistentTrack ?? null;
    const aTrack = remote?.tracks?.audio?.persistentTrack ?? null;
    if (!vTrack && !aTrack) return;

    const key = `${vTrack?.id ?? ""}:${aTrack?.id ?? ""}`;
    if (key === this.mediaKey && this.videoEl.srcObject) {
      if (aTrack && aTrack.id !== this.remoteTrackId) this.tapRemoteAudio(aTrack);
      return;
    }
    this.mediaKey = key;

    // Video + audio from Daily — lips stay in sync with what the candidate hears.
    const tracks = [vTrack, aTrack].filter((t): t is MediaStreamTrack => Boolean(t));
    this.videoEl.muted = false;
    this.videoEl.srcObject = new MediaStream(tracks);
    void this.videoEl.play().catch(() => undefined);
    if (aTrack) this.tapRemoteAudio(aTrack);
  }

  private tapRemoteAudio(track: MediaStreamTrack) {
    if (track.id === this.remoteTrackId && this.analyser) return;
    this.teardownRemoteTap();
    this.remoteTrackId = track.id;
    try {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.audioCtx = this.audioCtx ?? new AC();
      const ctx = this.audioCtx;
      void ctx.resume().catch(() => undefined);
      this.remoteSource = ctx.createMediaStreamSource(new MediaStream([track]));
      this.analyser = ctx.createAnalyser();
      this.analyser.fftSize = 512;
      this.analyser.smoothingTimeConstant = 0.3;
      this.remoteSource.connect(this.analyser);
      // Do not connect to destination — <video> already plays Daily audio (lip-sync).
    } catch {
      this.teardownRemoteTap();
    }
  }

  private teardownRemoteTap() {
    try {
      this.remoteSource?.disconnect();
    } catch {
      /* ignore */
    }
    this.remoteSource = null;
    this.analyser = null;
    this.remoteTrackId = "";
  }

  private sampleRemoteAudio() {
    if (!this.analyser) return;
    const buf = this.tdBuf;
    this.analyser.getByteTimeDomainData(buf);
    let sum = 0;
    for (let i = 0; i < buf.length; i++) {
      const d = (buf[i]! - 128) / 128;
      sum += d * d;
    }
    const rms = Math.sqrt(sum / buf.length);
    if (rms >= REMOTE_RMS_THRESHOLD) {
      this.remoteLoudUntil = performance.now() + REMOTE_SILENCE_HANG_MS;
      this.levelValue = Math.min(0.9, 0.25 + rms);
    }
  }
}
