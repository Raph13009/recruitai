import { MicCapture, MIC_SAMPLE_RATE, type AudioSink, type PcmPlayer } from "@/lib/client/audio";
import type { AvatarHandle } from "@/lib/client/avatar";
import type { TavusEchoAvatar } from "@/lib/client/tavus-echo";
import { postJson, type EngineHandlers, type InterviewEngine, type Role } from "@/lib/client/engine";
import { sessionApi } from "@/lib/client/session-api";
import { resamplePcm16Base64 } from "@/lib/client/pcm-resample";
import type { InterviewProgress } from "@/lib/interview/progress";

/** Short tail after Daily goes quiet before accepting candidate audio. */
const POST_AGENT_MIC_GUARD_MS = 400;

export type OpenAiRealtimeInfo = {
  provider: "openai-realtime";
  model: string;
  client_secret: string;
  session: Record<string, unknown>;
  voice: string;
  ws_url: string;
};

const VOICE_LEVEL = 0.035;
const VOICE_HANG_MS = 500;
const MAX_AGENT_HOLD_MS = 45_000;
const OPENAI_INPUT_RATE = 24_000;

type RealtimeEvent = {
  type: string;
  delta?: string;
  transcript?: string;
  item_id?: string;
  call_id?: string;
  name?: string;
  arguments?: string;
  response?: {
    id?: string;
    status?: string;
    usage?: Record<string, number>;
  };
  error?: { message?: string; code?: string };
};

/**
 * OpenAI Realtime (WebSocket + PCM16 24 kHz) — compatible with LiveAvatar Lite `agent.speak`.
 * WebRTC Opus is intentionally not used here: LiveAvatar needs raw PCM frames, not Opus tracks.
 */
export class OpenAiRealtimeEngine implements InterviewEngine {
  readonly kind = "openai" as const;

  private mic = new MicCapture();
  private ws: WebSocket | null = null;
  private avatar: AvatarHandle | TavusEchoAvatar | null = null;
  private sink: AudioSink;
  private closing = false;
  private muted = false;
  private micStarted = false;
  private micStarting: Promise<boolean> | null = null;
  private micDeviceId: string | undefined;
  private pendingMicStream: MediaStream | null = null;
  private buffers: Record<Role, string> = { agent: "", candidate: "" };
  private saveQueue: Promise<unknown> = Promise.resolve();
  private endRequested = false;
  private endFired = false;
  private agentSpeaking = false;
  private candidateSpeaking = false;
  private generating = false;
  private agentTalking = false;
  private releaseTimer: ReturnType<typeof setTimeout> | null = null;
  private pendingTexts: string[] = [];
  private kickoff = "";
  private started = false;
  private lastVoiceAt = 0;
  private ticker: ReturnType<typeof setInterval> | null = null;
  private holdSince = 0;
  private speechEndedAt = 0;
  private latencyArmed = false;
  private firstAudioLogged = false;
  private sessionCostUsd = 0;
  private fnArgBuf = new Map<string, { name: string; args: string }>();
  /** True while the server has an in-flight response (response.create / VAD auto). */
  private responseActive = false;
  /** Request another response.create once the current one finishes. */
  private responseQueued = false;
  private activeResponseId: string | null = null;

  constructor(
    private readonly sessionToken: string,
    private readonly handlers: EngineHandlers,
    private readonly speaker: PcmPlayer,
  ) {
    this.sink = speaker;
  }

  get video(): boolean {
    return this.avatar !== null;
  }

  useAvatar(avatar: AvatarHandle | TavusEchoAvatar) {
    this.avatar = avatar;
    // Tavus Echo plays Daily A/V (lip-sync). Mic stays gated via sink.isPlaying duration.
    this.sink = avatar;
    this.handlers.onVideo(true);
  }

  dropAvatar(notice?: string) {
    const avatar = this.avatar;
    if (!avatar) return;
    this.avatar = null;
    this.sink = this.speaker;
    void avatar.stop();
    this.handlers.onVideo(false);
    if (!this.closing) this.handlers.onVoiceStream(this.speaker.voiceStream());
    if (notice && !this.closing) this.handlers.onNotice(notice);
  }

  async connect(
    info: OpenAiRealtimeInfo,
    opts: {
      micDeviceId?: string;
      resumed?: boolean;
      micEnabled?: boolean;
      micStream?: MediaStream | null;
    } = {},
  ): Promise<void> {
    await new Promise<void>((resolve, reject) => {
      const ws = new WebSocket(info.ws_url, ["realtime", `openai-insecure-api-key.${info.client_secret}`]);
      this.ws = ws;
      const timer = setTimeout(() => reject(new Error("Connexion OpenAI Realtime trop lente.")), 15_000);
      ws.onopen = () => {
        // Bind session (idempotent if already locked in the client secret).
        this.send({ type: "session.update", session: info.session });
      };
      ws.onmessage = (ev) => {
        let msg: RealtimeEvent;
        try {
          msg = JSON.parse(String(ev.data)) as RealtimeEvent;
        } catch {
          return;
        }
        if (msg.type === "session.updated" || msg.type === "session.created") {
          clearTimeout(timer);
          resolve();
        }
        void this.onEvent(msg);
      };
      ws.onerror = () => {
        clearTimeout(timer);
        reject(new Error("Erreur de connexion OpenAI Realtime."));
      };
      ws.onclose = () => {
        if (!this.started) {
          clearTimeout(timer);
          reject(new Error("Connexion OpenAI Realtime fermée."));
        } else if (!this.closing) this.fail("La connexion vocale OpenAI s'est interrompue.");
      };
    });

    await this.speaker.unlock();
    this.micDeviceId = opts.micDeviceId;
    this.pendingMicStream = opts.micStream ?? null;
    if (opts.micEnabled === false) {
      this.muted = true;
      this.pendingMicStream?.getTracks().forEach((t) => t.stop());
      this.pendingMicStream = null;
    } else await this.startMic();
    this.ticker = setInterval(() => this.tick(), 100);
    const typed =
      opts.micEnabled === false
        ? " Le candidat n'a pas de micro : il répond par écrit, tu l'entends en texte."
        : "";
    this.kickoff =
      (opts.resumed
        ? "La connexion est rétablie. Reprends l'entretien maintenant sans refaire l'ouverture."
        : "Commence l'entretien maintenant. Prononce ton ouverture exacte une seule fois (identité + poste + première question), puis attends ma réponse. Ne demande pas si je suis prêt.") +
      typed;
  }

  async unlock(): Promise<boolean> {
    const speakers = await this.speaker.unlock();
    return this.avatar ? this.avatar.unlock() : speakers;
  }

  begin() {
    if (this.started || !this.ws || this.closing) return;
    this.started = true;
    this.latencyArmed = true;
    this.speechEndedAt = performance.now();
    this.send({
      type: "conversation.item.create",
      item: {
        type: "message",
        role: "user",
        content: [{ type: "input_text", text: this.kickoff }],
      },
    });
    this.requestResponse();
  }

  async setMicMuted(muted: boolean): Promise<boolean> {
    if (this.micStarting) await this.micStarting;
    if (!muted && !this.micStarted) {
      this.micStarting = this.startMic().then(
        () => true,
        () => false,
      );
      const opened = await this.micStarting;
      this.micStarting = null;
      if (!opened) {
        this.mic.stop();
        if (!this.closing) {
          this.handlers.onNotice(
            "Le micro n'est pas accessible. Autorisez-le dans la barre d'adresse, ou continuez par écrit.",
          );
        }
        return false;
      }
    }
    if (muted === this.muted) return true;
    this.muted = muted;
    this.mic.setMuted(muted);
    if (muted) this.send({ type: "input_audio_buffer.clear" });
    return true;
  }

  sendText(text: string) {
    const clean = text.trim();
    if (!clean || !this.ws) return;
    this.flush("candidate");
    this.emitTurn("candidate", clean);
    this.latencyArmed = true;
    this.speechEndedAt = performance.now();
    this.firstAudioLogged = false;
    if (this.agentTalking) this.pendingTexts.push(clean);
    else {
      this.send({
        type: "conversation.item.create",
        item: {
          type: "message",
          role: "user",
          content: [{ type: "input_text", text: clean }],
        },
      });
      this.requestResponse();
    }
  }

  agentLevel(): number {
    return this.sink.level();
  }

  settle(): Promise<void> {
    return this.saveQueue.then(() => undefined);
  }

  close() {
    if (this.closing) return;
    this.closing = true;
    if (this.ticker) clearInterval(this.ticker);
    if (this.releaseTimer) clearTimeout(this.releaseTimer);
    this.flush();
    this.pendingMicStream?.getTracks().forEach((t) => t.stop());
    this.pendingMicStream = null;
    this.mic.stop();
    this.speaker.close();
    void this.avatar?.stop();
    this.avatar = null;
    try {
      this.ws?.close();
    } catch {
      /* ignore */
    }
    this.ws = null;
    void postJson(sessionApi(this.sessionToken, "openai-metrics"), {
      kind: "release_reserve",
    }).catch(() => undefined);
  }

  private send(payload: Record<string, unknown>) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(JSON.stringify(payload));
  }

  /**
   * Safe response.create: never overlaps an in-flight response (VAD or previous create).
   * Queues a follow-up if one is already running.
   */
  private requestResponse() {
    if (!this.ws || this.closing) return;
    if (this.responseActive) {
      this.responseQueued = true;
      return;
    }
    this.responseActive = true;
    this.responseQueued = false;
    this.send({ type: "response.create" });
  }

  private cancelActiveResponse() {
    if (!this.ws || this.closing) return;
    if (!this.responseActive && !this.generating) return;
    // Keep responseActive true until response.cancelled / response.done —
    // otherwise a follow-up response.create races the server cancel.
    this.send({ type: "response.cancel" });
    this.generating = false;
  }

  private onResponseFinished() {
    this.responseActive = false;
    this.activeResponseId = null;
    this.generating = false;
    if (this.responseQueued) {
      this.responseQueued = false;
      this.requestResponse();
    }
  }

  private async startMic() {
    const existing = this.pendingMicStream;
    this.pendingMicStream = null;
    await this.mic.start(
      (chunk) => {
        if (this.muted || !this.ws || this.agentTalking) return;
        const pcm24 = resamplePcm16Base64(chunk, MIC_SAMPLE_RATE, OPENAI_INPUT_RATE);
        this.send({ type: "input_audio_buffer.append", audio: pcm24 });
      },
      (level) => this.onMicLevel(this.agentTalking ? 0 : level),
      this.micDeviceId,
      existing,
    );
    if (this.closing) {
      this.mic.stop();
      return;
    }
    this.micStarted = true;
    this.mic.setMuted(this.muted);
  }

  private fail(message: string) {
    if (this.closing) return;
    this.handlers.onError(message);
  }

  private holdMic() {
    if (this.releaseTimer) clearTimeout(this.releaseTimer);
    this.releaseTimer = null;
    if (!this.agentTalking) {
      this.holdSince = performance.now();
      // Drop any avatar bleed already sitting in the Realtime input buffer.
      this.send({ type: "input_audio_buffer.clear" });
    }
    this.agentTalking = true;
  }

  private releaseMicWhenSilent() {
    if (this.releaseTimer) clearTimeout(this.releaseTimer);
    const check = () => {
      this.releaseTimer = null;
      if (this.closing) return;
      // A follow-up response.create may still be starting — wait, don't abort the release chain.
      if (this.generating || this.sink.isPlaying) {
        this.releaseTimer = setTimeout(check, 150);
        return;
      }
      // Brief guard for room echo, then reopen mic so the candidate can be heard.
      this.releaseTimer = setTimeout(() => {
        this.releaseTimer = null;
        if (this.closing || this.generating || this.sink.isPlaying) {
          if (!this.closing) this.releaseTimer = setTimeout(check, 150);
          return;
        }
        this.forceReleaseMic();
        this.send({ type: "input_audio_buffer.clear" });
      }, POST_AGENT_MIC_GUARD_MS);
    };
    check();
  }

  private forceReleaseMic() {
    this.agentTalking = false;
    this.holdSince = 0;
    if (this.pendingTexts.length && this.ws) {
      const text = this.pendingTexts.join("\n");
      this.pendingTexts = [];
      this.send({
        type: "conversation.item.create",
        item: {
          type: "message",
          role: "user",
          content: [{ type: "input_text", text }],
        },
      });
      this.requestResponse();
    }
  }

  private tick() {
    const speaking = this.sink.isPlaying;
    if (speaking !== this.agentSpeaking) {
      this.agentSpeaking = speaking;
      this.handlers.onAgentSpeaking(speaking);
    }
    // Safety valve only when playback already ended — never open the mic while the avatar still speaks.
    if (
      this.agentTalking &&
      this.holdSince &&
      performance.now() - this.holdSince > MAX_AGENT_HOLD_MS &&
      !this.sink.isPlaying
    ) {
      this.generating = false;
      this.forceReleaseMic();
    }
  }

  private onMicLevel(level: number) {
    const now = performance.now();
    if (level > VOICE_LEVEL) this.lastVoiceAt = now;
    const speaking = this.lastVoiceAt > 0 && now - this.lastVoiceAt < VOICE_HANG_MS;
    if (speaking === this.candidateSpeaking) return;
    this.candidateSpeaking = speaking;
    this.handlers.onCandidateSpeaking(speaking);
    this.avatar?.setListening(speaking);
    if (!speaking && this.lastVoiceAt > 0) {
      this.speechEndedAt = now;
      this.latencyArmed = true;
      this.firstAudioLogged = false;
    }
  }

  private isBenignOverlapError(message: string | undefined): boolean {
    if (!message) return false;
    // OpenAI / ElevenLabs race: cancel when nothing is active, or create while one runs.
    return (
      /active response in progress/i.test(message) ||
      /response_cancel_not_active/i.test(message) ||
      /no active response/i.test(message) ||
      /cancellation failed/i.test(message)
    );
  }

  private async onEvent(msg: RealtimeEvent) {
    if (msg.type === "error") {
      const message = msg.error?.message ?? "Erreur OpenAI Realtime.";
      // Overlap races are recoverable — never kill the interview for them.
      if (this.isBenignOverlapError(message)) {
        this.responseActive = false;
        this.generating = false;
        return;
      }
      this.fail(message);
      return;
    }

    if (msg.type === "response.created") {
      this.responseActive = true;
      this.activeResponseId = msg.response?.id ?? this.activeResponseId;
      return;
    }

    if (msg.type === "input_audio_buffer.speech_started") {
      // Interview style (same as Gemini): never barge-in / interrupt the interviewer.
      // Avatar echo into the mic used to cancel + conversation.interrupt mid-sentence.
      if (this.generating || this.agentTalking || this.agentSpeaking || this.sink.isPlaying) {
        this.send({ type: "input_audio_buffer.clear" });
      }
      return;
    }

    if (msg.type === "input_audio_buffer.speech_stopped") {
      // Server VAD with create_response:true will mint the next response itself.
      this.responseActive = true;
      this.speechEndedAt = performance.now();
      this.latencyArmed = true;
      this.firstAudioLogged = false;
      return;
    }

    if (
      msg.type === "response.output_audio.delta" ||
      msg.type === "response.audio.delta"
    ) {
      if (msg.delta) {
        this.generating = true;
        this.responseActive = true;
        this.holdMic();
        if (this.latencyArmed && !this.firstAudioLogged) {
          this.firstAudioLogged = true;
          const latencyMs = Math.max(0, Math.round(performance.now() - this.speechEndedAt));
          void postJson(sessionApi(this.sessionToken, "openai-metrics"), {
            kind: "latency",
            provider: "openai",
            latency_ms: latencyMs,
          }).catch(() => undefined);
        }
        this.sink.enqueue(msg.delta);
      }
      return;
    }

    if (
      msg.type === "response.output_audio_transcript.delta" ||
      msg.type === "response.audio_transcript.delta"
    ) {
      if (msg.delta) {
        this.holdMic();
        this.caption("agent", msg.delta);
      }
      return;
    }

    if (
      msg.type === "conversation.item.input_audio_transcription.delta" ||
      msg.type === "conversation.item.input_audio_transcription.completed"
    ) {
      const text = msg.delta ?? msg.transcript;
      if (text) this.caption("candidate", text);
      return;
    }

    if (msg.type === "response.function_call_arguments.delta") {
      const id = msg.call_id ?? msg.item_id ?? "";
      if (!id) return;
      const cur = this.fnArgBuf.get(id) ?? { name: msg.name ?? "", args: "" };
      if (msg.name) cur.name = msg.name;
      cur.args += msg.delta ?? "";
      this.fnArgBuf.set(id, cur);
      return;
    }

    if (
      msg.type === "response.function_call_arguments.done" ||
      msg.type === "response.output_item.done"
    ) {
      const id = msg.call_id ?? msg.item_id;
      if (!id) return;
      const cur = this.fnArgBuf.get(id);
      const name = msg.name ?? cur?.name;
      const rawArgs = msg.arguments ?? cur?.args ?? "{}";
      if (!name) return;
      this.fnArgBuf.delete(id);
      await this.runTool(id, name, rawArgs);
      return;
    }

    if (msg.type === "response.done" || msg.type === "response.cancelled") {
      this.sink.endTurn();
      this.flush();
      const usage = msg.response?.usage;
      if (usage && msg.type === "response.done") {
        void postJson(sessionApi(this.sessionToken, "openai-metrics"), {
          kind: "usage",
          usage,
        })
          .then((r) => {
            const usd = (r as { usd?: number }).usd;
            if (typeof usd === "number") this.sessionCostUsd += usd;
          })
          .catch(() => undefined);
      }
      // Clear generating before mic release — otherwise releaseMicWhenSilent no-ops forever.
      this.onResponseFinished();
      this.releaseMicWhenSilent();
      if (this.endRequested) this.fireEnd();
    }
  }

  private async runTool(callId: string, name: string, rawArgs: string) {
    let args: Record<string, unknown> = {};
    try {
      args = JSON.parse(rawArgs || "{}") as Record<string, unknown>;
    } catch {
      args = {};
    }
    let output = "Impossible d'enregistrer cette information pour le moment.";
    try {
      const res = await fetch(sessionApi(this.sessionToken, "memory"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, args }),
        signal: AbortSignal.timeout(8_000),
      });
      const data = (await res.json()) as { result?: string; error?: string; progress?: InterviewProgress };
      output = data.result ?? data.error ?? output;
      if (data.progress) this.handlers.onProgress(data.progress);
    } catch {
      /* keep default */
    }
    if (name === "end_interview") this.endRequested = true;
    this.send({
      type: "conversation.item.create",
      item: {
        type: "function_call_output",
        call_id: callId,
        output,
      },
    });
    // Tool outputs need a follow-up spoken turn; queue if a response is still open.
    this.requestResponse();
    if (this.endRequested) setTimeout(() => this.fireEnd(), 6000);
  }

  private caption(role: Role, chunk: string) {
    const other: Role = role === "agent" ? "candidate" : "agent";
    if (this.buffers[other]) this.flush(other);
    this.buffers[role] += chunk;
    this.handlers.onCaption(role, this.buffers[role].trim());
  }

  private flush(only?: Role) {
    for (const role of ["candidate", "agent"] as Role[]) {
      if (only && only !== role) continue;
      const text = this.buffers[role].trim();
      this.buffers[role] = "";
      if (text) this.emitTurn(role, text);
    }
  }

  private emitTurn(role: Role, text: string) {
    this.handlers.onTurn(role, text);
    this.saveQueue = this.saveQueue.then(() =>
      postJson(sessionApi(this.sessionToken, "transcript"), {
        turns: [{ role, text: text.slice(0, 2000) }],
      }).catch(() => undefined),
    );
  }

  private fireEnd() {
    if (this.endFired) return;
    this.endFired = true;
    const startedAt = Date.now();
    const wait = () => {
      if (this.closing) return;
      if (this.sink.isPlaying && Date.now() - startedAt < 30_000) setTimeout(wait, 250);
      else this.handlers.onEnded();
    };
    wait();
  }
}
