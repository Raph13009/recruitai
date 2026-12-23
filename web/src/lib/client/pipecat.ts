import { PipecatClient, RTVIEvent } from "@pipecat-ai/client-js";
import { SmallWebRTCTransport } from "@pipecat-ai/small-webrtc-transport";
import type { EngineHandlers, InterviewEngine, Role } from "@/lib/client/engine";
import { postJson } from "@/lib/client/engine";
import { sessionApi } from "@/lib/client/session-api";
import type { PipecatSessionInfo } from "@/lib/pipecat/session";

/**
 * Audio-only Pipecat Lab client (RTVI + SmallWebRTC).
 * No avatar — connects to the local official-cascade bot.
 */
export class PipecatEngine implements InterviewEngine {
  readonly kind = "pipecat" as const;
  private client: PipecatClient | null = null;
  private closing = false;
  private muted = false;
  private botLevel = 0;
  private agentBuf = "";
  private saveQueue: Promise<unknown> = Promise.resolve();
  private ready = false;

  constructor(
    private readonly sessionToken: string,
    private readonly handlers: EngineHandlers,
  ) {}

  get video(): boolean {
    return false;
  }

  async connect(info: PipecatSessionInfo, opts: { micEnabled?: boolean } = {}): Promise<void> {
    const transport = new SmallWebRTCTransport({
      iceServers: [{ urls: "stun:stun.l.google.com:19302" }],
    });

    const client = new PipecatClient({
      transport,
      enableCam: false,
      enableMic: opts.micEnabled !== false,
      callbacks: {
        onBotReady: () => {
          this.ready = true;
        },
        onDisconnected: () => {
          if (!this.closing) this.handlers.onNotice("Connexion Pipecat interrompue.");
        },
        onError: (msg) => {
          const detail =
            typeof msg === "object" && msg && "data" in msg
              ? JSON.stringify((msg as { data?: unknown }).data)
              : String(msg);
          this.handlers.onError(`Pipecat: ${detail}`);
        },
        onUserTranscript: (data) => {
          if (!data?.text) return;
          this.handlers.onCaption("candidate", data.text);
          if (data.final) {
            this.handlers.onTurn("candidate", data.text);
            this.persist("candidate", data.text);
          }
        },
        onBotTranscript: (data) => {
          if (!data?.text) return;
          this.agentBuf += data.text;
          this.handlers.onCaption("agent", this.agentBuf);
        },
        onBotTtsText: (data) => {
          // Prefer spoken TTS text for captions when available.
          if (data?.text) this.handlers.onCaption("agent", data.text);
        },
        onBotStoppedSpeaking: () => {
          this.handlers.onAgentSpeaking(false);
          const text = this.agentBuf.trim();
          if (text) {
            this.handlers.onTurn("agent", text);
            this.persist("agent", text);
          }
          this.agentBuf = "";
        },
        onBotStartedSpeaking: () => {
          this.handlers.onAgentSpeaking(true);
          this.agentBuf = "";
        },
        onUserStartedSpeaking: () => this.handlers.onCandidateSpeaking(true),
        onUserStoppedSpeaking: () => this.handlers.onCandidateSpeaking(false),
        onClientBotAudioLevel: (level) => {
          this.botLevel = level;
        },
      },
    });

    this.client = client;

    client.on(RTVIEvent.TrackStarted, (track, participant) => {
      if (participant?.local || track.kind !== "audio") return;
      // Browser autoplay: attach remote audio to a hidden element if the transport does not.
      let el = document.getElementById("pipecat-remote-audio") as HTMLAudioElement | null;
      if (!el) {
        el = document.createElement("audio");
        el.id = "pipecat-remote-audio";
        el.autoplay = true;
        el.setAttribute("playsinline", "true");
        document.body.appendChild(el);
      }
      const stream = new MediaStream([track]);
      el.srcObject = stream;
      this.handlers.onVoiceStream(stream);
      void el.play().catch(() => {
        /* unlock() will retry from a click */
      });
    });

    await client.connect({
      webrtcRequestParams: {
        endpoint: info.offerEndpoint,
        requestData: {
          mode: info.mode,
          stt_provider: info.sttProvider,
          tts_provider: info.ttsProvider,
          voice_id: info.voiceId,
        },
      },
    });
  }

  async setMicMuted(muted: boolean): Promise<boolean> {
    this.muted = muted;
    try {
      this.client?.enableMic(!muted);
      return true;
    } catch {
      return false;
    }
  }

  async unlock(): Promise<boolean> {
    const el = document.getElementById("pipecat-remote-audio") as HTMLAudioElement | null;
    if (!el) return this.ready;
    try {
      await el.play();
      return true;
    } catch {
      return false;
    }
  }

  begin(): void {
    // Opening is kicked by the bot on_client_ready / RTVI ready — nothing to send.
  }

  sendText(text: string): void {
    const trimmed = text.trim();
    if (!trimmed || !this.client) return;
    void this.client.sendText(trimmed);
    this.handlers.onTurn("candidate", trimmed);
    this.persist("candidate", trimmed);
  }

  agentLevel(): number {
    return this.botLevel;
  }

  async settle(): Promise<void> {
    await this.saveQueue;
  }

  close(): void {
    this.closing = true;
    const client = this.client;
    this.client = null;
    void client?.disconnect().catch(() => undefined);
    document.getElementById("pipecat-remote-audio")?.remove();
  }

  private persist(role: Role, text: string) {
    // Lab transcript route is fire-and-forget (no DB). Baseline has no interview tools yet.
    this.saveQueue = this.saveQueue
      .then(() => postJson(sessionApi(this.sessionToken, "transcript"), { role, text }))
      .catch(() => undefined);
  }
}
