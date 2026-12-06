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

/**
 * Tavus Echo avatar sink for OpenAI Realtime:
 * - OpenAI owns mic + brain + TTS (PCM16 24 kHz)
 * - We forward agent audio as conversation.echo (modality: audio)
 * - Daily room plays Tavus face + echoed audio (OpenAI speaker stays silent when attached)
 *
 * Note: OpenAI Realtime WebSocket is NOT a Tavus connector. Echo audio is the supported
 * thin bridge without LiveKit/Pipecat. Lip-sync quality depends on Echo ingest latency.
 */
export class TavusEchoAvatar implements AudioSink {
  private call: DailyCall | null = null;
  private closing = false;
  private playing = false;
  private levelValue = 0;
  private queue: Uint8Array[] = [];
  private flushTimer: ReturnType<typeof setTimeout> | null = null;
  private inferenceId = crypto.randomUUID();
  private conversationId = "";

  constructor(
    private readonly videoEl: HTMLVideoElement,
    private readonly onDisconnected: () => void,
  ) {}

  get isPlaying(): boolean {
    return this.playing;
  }

  level(): number {
    return this.levelValue;
  }

  async connect(info: TavusEchoInfo): Promise<void> {
    this.conversationId = info.conversation_id;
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

  /** PCM16 base64 chunk from OpenAI Realtime (24 kHz). */
  enqueue(pcm16Base64: string) {
    if (this.closing || !this.call) return;
    const bytes = base64ToBytes(pcm16Base64);
    if (!bytes.length) return;
    this.queue.push(bytes);
    this.playing = true;
    this.levelValue = 0.4;
    if (this.flushTimer) clearTimeout(this.flushTimer);
    // Batch ~120 ms of audio before sending an echo frame.
    this.flushTimer = setTimeout(() => this.flushAudio(false), 120);
  }

  endTurn() {
    this.flushAudio(true);
    this.playing = false;
    this.levelValue = 0.05;
    this.inferenceId = crypto.randomUUID();
  }

  interrupt() {
    if (this.flushTimer) clearTimeout(this.flushTimer);
    this.queue = [];
    this.playing = false;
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
    try {
      await this.call?.leave();
      this.call?.destroy();
    } catch {
      /* ignore */
    }
    this.call = null;
    this.videoEl.srcObject = null;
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
        sample_rate: 24_000,
        inference_id: this.inferenceId,
        done: done ? "true" : "false",
      },
    });
  }

  private attachRemoteMedia() {
    if (!this.call) return;
    const parts = Object.values(this.call.participants());
    const remote = parts.find((p) => !p.local);
    const vTrack = remote?.tracks?.video?.persistentTrack;
    const aTrack = remote?.tracks?.audio?.persistentTrack;
    if (!vTrack && !aTrack) return;
    const stream = new MediaStream();
    if (vTrack) stream.addTrack(vTrack);
    if (aTrack) stream.addTrack(aTrack);
    this.videoEl.srcObject = stream;
    void this.videoEl.play().catch(() => undefined);
  }
}
