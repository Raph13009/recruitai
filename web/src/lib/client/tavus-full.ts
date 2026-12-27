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

/** Candidate wants to stop — hang up after the agent's short goodbye. */
const CANDIDATE_LEAVE =
  /\b(je dois (y )?aller|je (dois|vais) partir|on se revoit|on se rappelle|raccroch|mettre un terme|stop(pe)? (l['’]?appel|l['’]?entretien)|termine(r|z)? (l['’]?appel|l['’]?entretien)|bye\b|à plus|a plus tard|au revoir)\b/i;

/** Agent has said goodbye — force hang-up even if end_call tool was skipped. */
const AGENT_FAREWELL =
  /\b(au revoir|bonne (journée|soirée|continuation)|à bientôt|je vous souhaite)\b/i;

/**
 * Tavus Full Pipeline: Daily room hosts STT/LLM/TTS/Face.
 * Hang-up must actually end the Tavus conversation (API /end) and leave Daily.
 */
export class TavusFullEngine implements InterviewEngine {
  readonly kind = "tavus" as const;
  private call: DailyCall | null = null;
  private conversationId: string | null = null;
  private closing = false;
  private muted = false;
  private videoActive = false;
  private endFired = false;
  private buffers: Record<Role, string> = { agent: "", candidate: "" };
  private saveQueue: Promise<unknown> = Promise.resolve();
  private agentSpeaking = false;
  /** Candidate asked to leave — hang up after the next agent farewell (or timeout). */
  private leaveRequested = false;
  private hangupWanted = false;
  private farewellHeard = false;
  private hangupTimer: ReturnType<typeof setTimeout> | null = null;
  /** end_call arrived while she was still speaking — answer the tool only after the sentence. */
  private pendingEndCallId: string | null = null;
  private micStream: MediaStream | null = null;
  private voiceTrackId: string | null = null;

  constructor(
    private readonly sessionToken: string,
    private readonly handlers: EngineHandlers,
    private readonly videoEl: HTMLVideoElement | null,
  ) {}

  get video(): boolean {
    return this.videoActive;
  }

  /** Takes over `micStream` and stops it at the end of the call. */
  async connect(
    info: TavusFullInfo,
    opts: { micEnabled?: boolean; micStream?: MediaStream | null } = {},
  ): Promise<void> {
    this.conversationId = info.conversation_id;
    this.micStream = opts.micStream ?? null;
    const Daily = (await import("@daily-co/daily-js")).default;
    const call = Daily.createCallObject({
      subscribeToTracksAutomatically: true,
      // A second getUserMedia call mutes the first one on iPhone, so the open track goes to Daily.
      audioSource: opts.micEnabled !== false && (this.micStream?.getAudioTracks()[0] ?? true),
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
      if (this.closing) return;
      void this.hangUp({ notifyServer: true });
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
    this.noteCandidateText(clean);
    this.call.sendAppMessage({
      message_type: "conversation",
      event_type: "conversation.respond",
      conversation_id: this.conversationId,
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
    this.clearHangupTimer();
    void this.hangUp({ notifyServer: true, completeSession: false });
  }

  private clearHangupTimer() {
    if (this.hangupTimer) {
      clearTimeout(this.hangupTimer);
      this.hangupTimer = null;
    }
  }

  /** Ask to hang up, then wait until the goodbye has actually been spoken. */
  private requestHangUp() {
    if (this.closing) return;
    this.hangupWanted = true;
    this.armHangUp();
  }

  private armHangUp() {
    if (!this.hangupWanted || this.closing) return;
    this.clearHangupTimer();
    // The last syllable needs a short tail. If she is still talking, or the goodbye
    // has not been said yet, keep the line open until a speaking event rearms this.
    const ready = this.farewellHeard && !this.agentSpeaking;
    // After the first goodbye, leave only a short beat. A final transcript must not restart a long wait.
    const delayMs = ready ? 500 : this.farewellHeard ? 1_200 : this.agentSpeaking ? 8_000 : 4_000;
    this.hangupTimer = setTimeout(() => {
      this.hangupTimer = null;
      this.finishEndCallTool(true);
      void this.hangUp({ notifyServer: true });
    }, delayMs);
  }

  private noteCandidateText(text: string) {
    if (this.closing || !CANDIDATE_LEAVE.test(text)) return;
    this.leaveRequested = true;
    // If the agent never says goodbye / never calls end_call, still cut after a short window.
    this.clearHangupTimer();
    this.hangupTimer = setTimeout(() => {
      this.hangupTimer = null;
      this.requestHangUp();
    }, 12_000);
  }

  private noteAgentText(text: string) {
    if (this.closing || !AGENT_FAREWELL.test(text)) return;
    this.farewellHeard = true;
    if (this.leaveRequested || /\bau revoir\b/i.test(text) || this.hangupWanted) this.requestHangUp();
  }

  private noteAgentSpeaking(speaking: boolean) {
    this.agentSpeaking = speaking;
    this.handlers.onAgentSpeaking(speaking);
    if (this.hangupWanted) this.armHangUp();
  }

  private finishEndCallTool(force = false) {
    if (!this.pendingEndCallId || (!force && this.agentSpeaking)) return;
    const callId = this.pendingEndCallId;
    this.pendingEndCallId = null;
    this.sendToolResult(callId, "La phrase d'au revoir est terminée.");
  }

  private async hangUp(opts: { notifyServer?: boolean; completeSession?: boolean } = {}) {
    const completeSession = opts.completeSession !== false;
    if (this.closing) {
      if (completeSession) this.fireEnd();
      return;
    }
    this.closing = true;
    this.clearHangupTimer();
    this.agentSpeaking = false;
    this.finishEndCallTool(true);
    this.flush();

    const conversationId = this.conversationId;

    // 1) End Tavus conversation first so the replica actually disconnects (minutes stop).
    if (opts.notifyServer !== false && conversationId) {
      try {
        await postJson(sessionApi(this.sessionToken, "tavus-end"), { conversation_id: conversationId });
      } catch {
        /* still leave Daily */
      }
    }

    // 2) Leave Daily room.
    try {
      await this.call?.leave();
    } catch {
      /* ignore */
    }
    try {
      this.call?.destroy();
    } catch {
      /* ignore */
    }
    this.call = null;
    this.micStream?.getTracks().forEach((t) => t.stop());
    this.micStream = null;
    if (this.videoEl) {
      this.videoEl.srcObject = null;
    }
    if (completeSession) this.fireEnd();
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
    if (aTrack && aTrack.id !== this.voiceTrackId) {
      this.voiceTrackId = aTrack.id;
      this.handlers.onVoiceStream(new MediaStream([aTrack]));
    }
    if (!this.videoActive) {
      this.videoActive = true;
      this.handlers.onVideo(true);
    }
  }

  private async onAppMessage(raw: unknown) {
    if (!raw || typeof raw !== "object") return;
    const msg = raw as {
      event_type?: string;
      message_type?: string;
      conversation_id?: string;
      properties?: Record<string, unknown>;
    };
    const type = msg.event_type ?? "";
    const props = msg.properties ?? {};

    if (type === "conversation.utterance" || type === "conversation.utterance_streaming") {
      const role: Role = props.role === "user" ? "candidate" : "agent";
      const text = String(props.speech ?? props.text ?? props.delta ?? "");
      if (!text) return;
      // A final transcript often arrives after the voice has stopped. Only live speech keeps the turn open.
      if (role === "agent" && type === "conversation.utterance_streaming") this.noteAgentSpeaking(true);
      this.caption(role, text);
      if (role === "agent") this.noteAgentText(text);
      if (type === "conversation.utterance") {
        this.flush(role);
        if (role === "candidate") this.noteCandidateText(text);
      }
      return;
    }

    if (
      type === "conversation.toolcall" ||
      type === "conversation.tool_call" ||
      type === "conversation.replica_tool_call"
    ) {
      const name = String(
        props.name ?? props.tool_name ?? props.function_name ?? (props.tool as { name?: string } | undefined)?.name ?? "",
      );
      const callId = String(props.tool_call_id ?? props.call_id ?? crypto.randomUUID());
      const argsRaw = props.arguments ?? props.args ?? {};
      const args = typeof argsRaw === "string" ? safeJson(argsRaw) : (argsRaw as Record<string, unknown>);
      await this.runTool(callId, name, args);
      return;
    }

    if (
      type === "conversation.shutdown" ||
      type === "system.shutdown" ||
      type.includes("conversation.ended") ||
      type.includes("replica.left") ||
      type === "conversation.overlay_closed"
    ) {
      this.requestHangUp();
      return;
    }

    if (type.includes("started_speaking") || type.includes("stopped_speaking")) {
      const speaking = type.includes("started");
      const who = String(props.participant ?? props.role ?? "");
      if (who.includes("replica") || who.includes("pal") || who.includes("agent") || who === "") {
        this.noteAgentSpeaking(speaking);
      } else {
        this.handlers.onCandidateSpeaking(speaking);
      }
    }
  }

  private sendToolResult(callId: string, output: string) {
    this.call?.sendAppMessage({
      message_type: "conversation",
      event_type: "conversation.tool_result",
      conversation_id: this.conversationId,
      properties: {
        tool_call_id: callId,
        output,
        status: "success",
      },
    });
  }

  private async runTool(callId: string, name: string, args: Record<string, unknown>) {
    const hangup = name === "end_call" || name === "end_interview";

    if (hangup) {
      // Tavus expects `output` (not `result`) + conversation_id to resolve the system tool.
      // Do not answer or cut yet: the goodbye is often still being spoken when this tool arrives.
      this.pendingEndCallId = callId;
      this.requestHangUp();
      return;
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
    this.sendToolResult(callId, output);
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
    const conversationId = this.conversationId ?? undefined;
    this.saveQueue = this.saveQueue.then(() =>
      postJson(sessionApi(this.sessionToken, "transcript"), {
        turns: [{ role, text: text.slice(0, 2000) }],
        conversation_id: conversationId,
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
