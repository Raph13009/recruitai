import { PcmPlayer } from "@/lib/client/audio";
import { connectAvatar } from "@/lib/client/avatar";
import { DemoVoiceEngine } from "@/lib/client/demo-voice";
import { postJson, type EngineHandlers, type InterviewEngine } from "@/lib/client/engine";
import { GeminiEngine, type LiveTokenInfo } from "@/lib/client/gemini-live";
import { OpenAiRealtimeEngine, type OpenAiRealtimeInfo } from "@/lib/client/openai-realtime";
import { PipecatEngine } from "@/lib/client/pipecat";
import { sessionApi } from "@/lib/client/session-api";
import { TavusEchoAvatar, type TavusEchoInfo } from "@/lib/client/tavus-echo";
import { TavusFullEngine, type TavusFullInfo } from "@/lib/client/tavus-full";
import { primeSpeechSynthesis } from "@/lib/client/media-unlock";
import type { PipecatSessionInfo } from "@/lib/pipecat/session";
interface LiveResponse {
  engine: "gemini" | "openai" | "demo" | "tavus_full" | "pipecat";
  persona: string;
  masculineVoice?: boolean;
  resumed?: boolean;
  gemini?: LiveTokenInfo;
  openai?: OpenAiRealtimeInfo;
  tavus?: TavusFullInfo;
  tavusEcho?: TavusEchoInfo | null;
  pipecat?: PipecatSessionInfo;
  avatar?: { sessionToken: string; sandbox: boolean } | null;
  notice?: string | null;
}

export interface StartOptions {
  token: string;
  wantVideo: boolean;
  video: HTMLVideoElement | null;
  micDeviceId?: string;
  micEnabled?: boolean;
  micStream?: MediaStream | null;
  /** The candidate's answer about the recording. Absent when the page did not ask. */
  recording?: { accepted: boolean; camera: boolean };
  handlers: EngineHandlers;
}

const AVATAR_LOST = "La vidéo s'est interrompue. L'entretien continue en audio.";
const SANDBOX_ENDED =
  "La vidéo de démonstration s'arrête après environ une minute (bac à sable de l'avatar). L'entretien continue en audio.";

export interface StartedInterview {
  engine: InterviewEngine;
  needsClick: boolean;
}

async function opening(engine: InterviewEngine): Promise<StartedInterview> {
  const audible = await engine.unlock();
  if (audible) engine.begin();
  return { engine, needsClick: !audible };
}

async function attachLiveAvatar(
  engine: GeminiEngine | OpenAiRealtimeEngine,
  info: LiveResponse,
  video: HTMLVideoElement | null,
  handlers: EngineHandlers,
) {
  if (!info.avatar) return;
  if (!video) {
    handlers.onNotice("Élément vidéo manquant : l'avatar ne peut pas s'afficher. L'entretien continue en audio.");
    return;
  }
  const sandbox = info.avatar.sandbox;
  try {
    const avatar = await connectAvatar({
      sessionToken: info.avatar.sessionToken,
      video,
      onDisconnected: () => engine.dropAvatar(sandbox ? SANDBOX_ENDED : AVATAR_LOST),
    });
    engine.useAvatar(avatar);
  } catch (err) {
    handlers.onNotice(
      `Avatar LiveAvatar indisponible (${err instanceof Error ? err.message : "erreur"}). Audio seul.`,
    );
  }
}

/** Shares the interviewer's voice, from the avatar when it speaks and from the speakers otherwise. */
function shareVoice(engine: InterviewEngine, speaker: PcmPlayer, opts: StartOptions) {
  const avatarSound = engine.video ? opts.video?.srcObject : null;
  opts.handlers.onVoiceStream(avatarSound instanceof MediaStream ? avatarSound : speaker.voiceStream());
}

async function attachTavusEcho(
  engine: OpenAiRealtimeEngine,
  info: LiveResponse,
  video: HTMLVideoElement | null,
  handlers: EngineHandlers,
) {
  if (!info.tavusEcho) return;
  if (!video) {
    handlers.onNotice("Élément vidéo manquant : Tavus Echo ne peut pas s'afficher. Audio seul.");
    return;
  }
  try {
    const echo = new TavusEchoAvatar(video, () => engine.dropAvatar(AVATAR_LOST));
    await echo.connect(info.tavusEcho);
    engine.useAvatar(echo);
    handlers.onVideo(true);
  } catch (err) {
    handlers.onNotice(
      `Avatar Tavus Echo indisponible (${err instanceof Error ? err.message : "erreur"}). Audio seul.`,
    );
  }
}

/**
 * Opens the call: asks the server which engine to run, connects the video avatar when there is
 * one, then the voice. Must be called straight from a click handler so audio is allowed to start.
 */
export async function startInterview(opts: StartOptions): Promise<StartedInterview> {
  primeSpeechSynthesis();
  const speaker = new PcmPlayer();
  void speaker.prepare();

  let info: LiveResponse;
  try {
    info = await postJson<LiveResponse>(sessionApi(opts.token, "live"), {
      video: opts.wantVideo, recording: opts.recording,
    });
  } catch (err) {
    speaker.close();
    opts.micStream?.getTracks().forEach((t) => t.stop());
    throw err;
  }

  if (info.engine === "tavus_full" && info.tavus) {
    speaker.close();
    const engine = new TavusFullEngine(opts.token, opts.handlers, opts.video);
    try {
      await engine.connect(info.tavus, { micEnabled: opts.micEnabled, micStream: opts.micStream });
    } catch (err) {
      engine.close();
      opts.micStream?.getTracks().forEach((t) => t.stop());
      throw err instanceof Error
        ? err
        : new Error("Impossible de démarrer Tavus Full Pipeline.");
    }
    return opening(engine);
  }

  if (info.engine === "pipecat" && info.pipecat) {
    speaker.close();
    if (info.notice) opts.handlers.onNotice(info.notice);
    const engine = new PipecatEngine(opts.token, opts.handlers);
    try {
      await engine.connect(info.pipecat, { micEnabled: opts.micEnabled });
      opts.micStream?.getTracks().forEach((t) => t.stop());
    } catch (err) {
      engine.close();
      opts.micStream?.getTracks().forEach((t) => t.stop());
      throw err instanceof Error
        ? err
        : new Error(
            "Impossible de démarrer Pipecat. Vérifie que le bot tourne (`cd bot && uv run bot.py`).",
          );
    }
    return opening(engine);
  }

  if (info.engine === "demo" || (!info.gemini && !info.openai)) {
    speaker.close();
    opts.micStream?.getTracks().forEach((t) => t.stop());
    const demo = new DemoVoiceEngine(opts.token, opts.handlers, {
      masculineVoice: info.masculineVoice === true,
      micEnabled: opts.micEnabled,
    });
    await demo.start();
    return opening(demo);
  }

  if (info.notice) opts.handlers.onNotice(info.notice);

  if (info.engine === "openai" && info.openai) {
    const engine = new OpenAiRealtimeEngine(opts.token, opts.handlers, speaker);
    if (info.tavusEcho) await attachTavusEcho(engine, info, opts.video, opts.handlers);
    else await attachLiveAvatar(engine, info, opts.video, opts.handlers);
    shareVoice(engine, speaker, opts);
    try {
      await engine.connect(info.openai, {
        micDeviceId: opts.micDeviceId,
        resumed: info.resumed,
        micEnabled: opts.micEnabled,
        micStream: opts.micStream,
      });
    } catch (err) {
      engine.close();
      opts.micStream?.getTracks().forEach((t) => t.stop());
      throw err instanceof Error && err.name === "NotAllowedError"
        ? new Error("Le micro est bloqué. Autorisez-le dans la barre d'adresse du navigateur, puis réessayez.")
        : new Error("Impossible de démarrer OpenAI Realtime. Vérifiez OPENAI_API_KEY, puis réessayez.");
    }
    return opening(engine);
  }

  const engine = new GeminiEngine(opts.token, opts.handlers, speaker);
  await attachLiveAvatar(engine, info, opts.video, opts.handlers);
  shareVoice(engine, speaker, opts);

  try {
    await engine.connect(info.gemini!, {
      micDeviceId: opts.micDeviceId,
      resumed: info.resumed,
      micEnabled: opts.micEnabled,
      micStream: opts.micStream,
    });
  } catch (err) {
    engine.close();
    opts.micStream?.getTracks().forEach((t) => t.stop());
    throw err instanceof Error && err.name === "NotAllowedError"
      ? new Error("Le micro est bloqué. Autorisez-le dans la barre d'adresse du navigateur, puis réessayez.")
      : new Error("Impossible de démarrer la voix de l'entretien. Vérifiez votre connexion, puis réessayez.");
  }
  return opening(engine);
}
