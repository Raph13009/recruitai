import {
  findLabPipecatVoice,
  LAB_PIPECAT_VOICES,
  normalizeLabSttProvider,
  type LabSttProvider,
  type LabTtsProvider,
} from "@/lib/pipecat/voices";
import { isLabTavusFaceId, LAB_TAVUS_FACES } from "@/lib/tavus/faces-shared";

/** Lab = Pipecat audio, or Tavus Full with Audrey/Thomas. */
export const LAB_ENGINES = [
  {
    id: "pipecat_reference",
    label: "Pipecat Reference",
    hint: "Prompt quickstart officiel. Audio seul.",
  },
  {
    id: "pipecat_recruitai_v1",
    label: "RecruitAI V1 · Fideliance",
    hint: "Instructions modulaires Audrey · Collaborateur Comptable Baulne.",
  },
] as const;

export type LabEngineId = (typeof LAB_ENGINES)[number]["id"];
/** TTS provider inside Pipecat. */
export type LabVoiceProvider = LabTtsProvider;
export type LabAvatarProvider = "none" | "tavus";
export type LabPromptMode = "reference" | "recruitai-v1";

export const LAB_COOKIE = "recruitai_lab";

export type LabPreference = {
  engine: LabEngineId;
  /** STT inside Pipecat: OpenAI Realtime or Deepgram. */
  sttProvider: LabSttProvider;
  voiceProvider: LabVoiceProvider;
  voiceId: string | null;
  avatarProvider: LabAvatarProvider;
  avatarId: string | null;
  faceId: string | null;
  at: string;
};

export function promptModeFromEngine(engine: LabEngineId): LabPromptMode {
  return engine === "pipecat_reference" ? "reference" : "recruitai-v1";
}

export function engineFromPromptMode(mode: LabPromptMode): LabEngineId {
  return mode === "reference" ? "pipecat_reference" : "pipecat_recruitai_v1";
}

export function deriveLabEngine(input: { promptMode: LabPromptMode }): LabEngineId {
  return engineFromPromptMode(input.promptMode);
}

export function isLabEngine(value: string): value is LabEngineId {
  return LAB_ENGINES.some((e) => e.id === value);
}

function firstVoice(provider: LabVoiceProvider) {
  return LAB_PIPECAT_VOICES.find((v) => v.ttsProvider === provider) ?? LAB_PIPECAT_VOICES[0];
}

function normalizeAvatarProvider(value: unknown): LabAvatarProvider {
  return value === "tavus" ? "tavus" : "none";
}

function normalizeFaceId(avatarProvider: LabAvatarProvider, faceId: unknown): string | null {
  if (avatarProvider !== "tavus") return null;
  if (typeof faceId === "string" && isLabTavusFaceId(faceId)) return faceId;
  return LAB_TAVUS_FACES[0].id;
}

/** Map any cookie (incl. legacy) onto Lab prefs. */
export function parseLabPreference(raw: string | undefined | null): LabPreference | null {
  if (!raw) return null;
  try {
    let text = raw;
    if (text.includes("%7B") || text.startsWith("%7b")) {
      try {
        text = decodeURIComponent(text);
      } catch {
        /* keep raw */
      }
    }
    const parsed = JSON.parse(text) as Partial<LabPreference> & {
      engine?: string;
      promptMode?: string;
      sttProvider?: string;
    };
    const at = parsed.at ?? new Date(0).toISOString();
    const age = Date.now() - Date.parse(at);
    if (!Number.isFinite(age) || age > 7 * 24 * 60 * 60 * 1000) return null;

    let engine: LabEngineId = "pipecat_recruitai_v1";
    if (
      parsed.engine === "pipecat_reference" ||
      parsed.promptMode === "reference" ||
      parsed.voiceProvider === ("pipecat_reference" as never)
    ) {
      engine = "pipecat_reference";
    } else if (parsed.engine === "pipecat_recruitai_v1" || parsed.promptMode === "recruitai-v1") {
      engine = "pipecat_recruitai_v1";
    } else if (parsed.engine && isLabEngine(parsed.engine)) {
      engine = parsed.engine;
    }

    // Legacy LiveAvatar / other stacks → audio only. Only explicit "tavus" keeps video.
    const avatarProvider = normalizeAvatarProvider(parsed.avatarProvider);

    let voice = findLabPipecatVoice(typeof parsed.voiceId === "string" ? parsed.voiceId : null);
    if (parsed.voiceProvider === "openai" || parsed.voiceProvider === "elevenlabs") {
      if (voice.ttsProvider !== parsed.voiceProvider) {
        voice = firstVoice(parsed.voiceProvider);
      }
    }

    const faceId = normalizeFaceId(avatarProvider, parsed.faceId);

    return {
      engine,
      sttProvider: normalizeLabSttProvider(parsed.sttProvider),
      voiceProvider: voice.ttsProvider,
      voiceId: voice.id,
      avatarProvider,
      avatarId: null,
      faceId,
      at,
    };
  } catch {
    return null;
  }
}
