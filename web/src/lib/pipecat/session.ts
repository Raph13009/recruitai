import { env } from "@/lib/env";
import type { LabSttProvider, LabTtsProvider } from "@/lib/pipecat/voices";

export type PipecatMode = "reference" | "recruitai-v1";

export type PipecatSessionInfo = {
  provider: "pipecat";
  mode: PipecatMode;
  sttProvider: LabSttProvider;
  ttsProvider: LabTtsProvider;
  voiceId: string;
  /** Base URL of the local Pipecat runner (SmallWebRTC). */
  botUrl: string;
  /** Offer endpoint for `@pipecat-ai/small-webrtc-transport`. */
  offerEndpoint: string;
};

/** Map Lab engine id → Pipecat bot mode. */
export function pipecatModeFromEngine(engine: string): PipecatMode | null {
  if (engine === "pipecat_reference") return "reference";
  if (engine === "pipecat_recruitai_v1") return "recruitai-v1";
  return null;
}

/**
 * Connection info for the Lab Pipecat client.
 * The Python bot must already be running (`cd bot && uv run bot.py`).
 */
export function createPipecatSessionInfo(input: {
  mode: PipecatMode;
  sttProvider: LabSttProvider;
  ttsProvider: LabTtsProvider;
  voiceId: string;
}): PipecatSessionInfo {
  const botUrl = env.pipecatBotUrl().replace(/\/$/, "");
  return {
    provider: "pipecat",
    mode: input.mode,
    sttProvider: input.sttProvider,
    ttsProvider: input.ttsProvider,
    voiceId: input.voiceId,
    botUrl,
    offerEndpoint: `${botUrl}/api/offer`,
  };
}
