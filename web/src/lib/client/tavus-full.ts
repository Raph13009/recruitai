import type { EngineHandlers, InterviewEngine, Role } from "@/lib/client/engine";
import { postJson } from "@/lib/client/engine";
import { sessionApi } from "@/lib/client/session-api";
import type { InterviewProgress } from "@/lib/interview/progress";

export type TavusFullInfo = {
  provider: "tavus";
  mode: "full";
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
  sendAppMessage: (msg: unknown, to?: string | string[]) => void;
  on: (event: string, handler: (...args: unknown[]) => void) => void;
  participants: () => Record<string, DailyParticipant>;
  updateParticipant?: (id: string, opts: { setSubscribedTracks?: unknown }) => void;
};

type DailyParticipant = {
  session_id: string;
  user_name?: string;
  local?: boolean;
  tracks?: {
    video?: { persistentTrack?: MediaStreamTrack | null; state?: string };
    audio?: { persistentTrack?: MediaStreamTrack | null; state?: string };
  };
};

/**
 * Tavus Full Pipeline: Daily room hosts STT/LLM/TTS/Face.
 * RecruitAI keeps transcript + memory via app-message tool/utterance events when available.
 */
export class TavusFullEngine implements InterviewEngine {
  readonly kind = "tavus" as const;
  private call: DailyCall | null = null;
  private closing = false;
  private muted = false;
  private videoActive = false;
  private endFired = false;
  private buffers: Record<Role, string> = { agent: "", candidate: "" };
  private saveQueue: Promise<unknown> = Promise.resolve();
  private agentSpeaking = false;

  constructor(
    private readonly sessionToken: string,
    private readonly handlers: EngineHandlers,
    private readonly videoEl: HTMLVideoElement | null,
  ) {}

  get video(): boolean {
    return this.videoActive;
  }

  async connect(info: TavusFullInfo, opts: { micEnabled?: boolean } = {}): Promise<void> {
    const Daily = (await import("@daily-co/daily-js")).default;
    const call = Daily.createCallObject({
      subscribeToTracksAutomatically: true,
      audioSource: opts.micEnabled !== false,
      videoSource: false,
    }) as unknown as DailyCall;
    this.call = call;

    call.on("joined-meeting", () => {
      this.attachRemoteMedia();
    });
    call.on("participant-updated", () => this.attachRemoteMedia());
    call.on("track-started", () => this.attachRemoteMedia());
    call.on("app-message", (ev) => {
      const data = (ev as { data?: unknown })?.data;
      void this.onAppMessage(data);
    });
    call.on("error", (ev) => {
      const msg = (ev as { errorMsg?: string })?.errorMsg ?? "Erreur Tavus / Daily.";
      if (!this.closing) this.handlers.onError(msg);
    });
    call.on("left-meeting", () => {
      if (!this.closing) this.handlers.onError("La conversation Tavus s'est terminée.");
    });

    await call.join({
      url: info.conversation_url,
      startVideoOff: true,
      startAudioOff: opts.micEnabled === false,
    });
    if (opts.micEnabled === false) {
      this.muted = true;
      call.setLocalAudio(false);
    }
  }

  async unlock(): Promise<boolean> {
    try {
      await this.videoEl?.play();
      return true;
    } catch {
      return false;
    }
  }

  begin() {
    // Full pipeline greets via custom_greeting when the participant joins.
  }

  async setMicMuted(muted: boolean): Promise<boolean> {
    this.muted = muted;
    this.call?.setLocalAudio(!muted);
    return true;
  }

  sendText(text: string) {
    const clean = text.trim();
    if (!clean || !this.call) return;
    this.emitTurn("candidate", clean);
    // Echo/respond interaction for typed answers in full pipeline.
    this.call.sendAppMessage({
      message_type: "conversation",
      event_type: "conversation.respond",
      properties: { text: clean },
    });
  }

  agentLevel(): number {
    return this.agentSpeaking ? 0.45 : 0.05;
  }

  settle(): Promise<void> {
    return this.saveQueue.then(() => undefined);
  }

  close() {
    if (this.closing) return;
    this.closing = true;
    this.flush();
    try {
      void this.call?.leave();
      this.call?.destroy();
    } catch {
      /* ignore */
    }
    this.call = null;
    if (this.videoEl) {
      this.videoEl.srcObject = null;
    }
  }

  private attachRemoteMedia() {
    if (!this.call || !this.videoEl) return;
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
    if (!this.videoActive) {
      this.videoActive = true;
      this.handlers.onVideo(true);
    }
  }

  private async onAppMessage(raw: unknown) {
    if (!raw || typeof raw !== "object") return;
    const msg = raw as {
      event_type?: string;
      properties?: Record<string, unknown>;
    };
    const type = msg.event_type ?? "";
    const props = msg.properties ?? {};

    if (type === "conversation.utterance" || type === "conversation.utterance_streaming") {
      const role: Role = props.role === "user" ? "candidate" : "agent";
      const text = String(props.speech ?? props.text ?? props.delta ?? "");
      if (!text) return;
      if (role === "agent") this.agentSpeaking = true;
      this.caption(role, text);
      if (type === "conversation.utterance") {
        this.flush(role);
        if (role === "agent") {
          this.agentSpeaking = false;
          this.handlers.onAgentSpeaking(false);
        }
      } else if (role === "agent") {
        this.handlers.onAgentSpeaking(true);
      }
      return;
    }

    if (type === "conversation.toolcall" || type === "conversation.tool_call") {
      const name = String(props.name ?? props.tool_name ?? "");
      const callId = String(props.tool_call_id ?? props.call_id ?? crypto.randomUUID());
      const argsRaw = props.arguments ?? props.args ?? {};
      const args = typeof argsRaw === "string" ? safeJson(argsRaw) : (argsRaw as Record<string, unknown>);
      await this.runTool(callId, name, args);
      return;
    }

    if (type.includes("started_speaking") || type.includes("stopped_speaking")) {
      const speaking = type.includes("started");
      const who = String(props.participant ?? props.role ?? "");
      if (who.includes("replica") || who.includes("agent") || who === "") {
        this.agentSpeaking = speaking;
        this.handlers.onAgentSpeaking(speaking);
      } else {
        this.handlers.onCandidateSpeaking(speaking);
      }
    }
  }

  private async runTool(callId: string, name: string, args: Record<string, unknown>) {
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
    this.call?.sendAppMessage({
      message_type: "conversation",
      event_type: "conversation.tool_result",
      properties: { tool_call_id: callId, result: output },
    });
    if (name === "end_interview") {
      setTimeout(() => this.fireEnd(), 1500);
    }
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
    this.handlers.onEnded();
  }
}

function safeJson(raw: string): Record<string, unknown> {
  try {
    return JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return {};
  }
}
