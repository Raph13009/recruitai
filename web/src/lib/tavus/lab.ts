/** Experimental interview stacks for Fideliance A/B (never the default for real candidates). */
export const LAB_ENGINES = [
  {
    id: "openai_liveavatar",
    label: "OpenAI Realtime + LiveAvatar",
    hint: "Référence actuelle (local).",
  },
  {
    id: "elevenlabs_liveavatar",
    label: "ElevenLabs Realtime + LiveAvatar",
    hint: "Voix ElevenLabs (dont clone) + visage LiveAvatar.",
  },
  {
    id: "elevenlabs_tavus_echo",
    label: "ElevenLabs Realtime + Tavus Echo",
    hint: "ElevenLabs parle ; Tavus anime le visage (Echo audio).",
  },
  {
    id: "gemini_liveavatar",
    label: "Gemini Live + LiveAvatar",
    hint: "Voix Gemini + visage LiveAvatar.",
  },
  {
    id: "tavus_full",
    label: "Tavus Full Pipeline",
    hint: "Tavus STT + LLM + TTS + Face.",
  },
  {
    id: "openai_tavus_echo",
    label: "OpenAI Realtime + Tavus Echo",
    hint: "OpenAI parle ; Tavus anime le visage (Echo audio).",
  },
] as const;

export type LabEngineId = (typeof LAB_ENGINES)[number]["id"];
export type LabVoiceProvider = "openai" | "gemini" | "elevenlabs" | "tavus";
export type LabAvatarProvider = "liveavatar" | "tavus" | "none";

export const LAB_COOKIE = "recruitai_lab";

export type LabPreference = {
  engine: LabEngineId;
  /** Explicit voice stack for the picker UI. */
  voiceProvider: LabVoiceProvider;
  voiceId: string | null;
  avatarProvider: LabAvatarProvider;
  /** LiveAvatar avatar id, or Tavus face id, depending on avatarProvider. */
  avatarId: string | null;
  /** @deprecated alias of Tavus face — kept for older cookies. */
  faceId: string | null;
  at: string;
};

export function deriveLabEngine(input: {
  voiceProvider: LabVoiceProvider;
  avatarProvider: LabAvatarProvider;
}): LabEngineId {
  if (input.voiceProvider === "tavus") return "tavus_full";
  if (input.avatarProvider === "tavus" && input.voiceProvider === "openai") return "openai_tavus_echo";
  if (input.avatarProvider === "tavus" && input.voiceProvider === "elevenlabs") return "elevenlabs_tavus_echo";
  // Gemini/OpenAI + Tavus face without matching echo stack → Full Pipeline (Tavus owns voice too).
  if (input.avatarProvider === "tavus") return "tavus_full";
  if (input.voiceProvider === "elevenlabs") return "elevenlabs_liveavatar";
  if (input.voiceProvider === "gemini") return "gemini_liveavatar";
  return "openai_liveavatar";
}

export function parseLabPreference(raw: string | undefined | null): LabPreference | null {
  if (!raw) return null;
  try {
    let text = raw;
    // Cookie may still be percent-encoded depending on how it was set / read.
    if (text.includes("%7B") || text.startsWith("%7b")) {
      try {
        text = decodeURIComponent(text);
      } catch {
        /* keep raw */
      }
    }
    const parsed = JSON.parse(text) as Partial<LabPreference> & { engine?: string };
    const at = parsed.at ?? new Date(0).toISOString();
    const age = Date.now() - Date.parse(at);
    if (!Number.isFinite(age) || age > 7 * 24 * 60 * 60 * 1000) return null;

    let voiceProvider = parsed.voiceProvider;
    let avatarProvider = parsed.avatarProvider;
    let engine = parsed.engine as LabEngineId | undefined;

    // Back-compat: old cookies only had engine + faceId.
    if (!voiceProvider || !avatarProvider) {
      if (!engine || !isLabEngine(engine)) return null;
      if (engine === "tavus_full") {
        voiceProvider = "tavus";
        avatarProvider = "tavus";
      } else if (engine === "openai_tavus_echo") {
        voiceProvider = "openai";
        avatarProvider = "tavus";
      } else if (engine === "gemini_liveavatar") {
        voiceProvider = "gemini";
        avatarProvider = "liveavatar";
      } else if (engine === "elevenlabs_liveavatar") {
        voiceProvider = "elevenlabs";
        avatarProvider = "liveavatar";
      } else if (engine === "elevenlabs_tavus_echo") {
        voiceProvider = "elevenlabs";
        avatarProvider = "tavus";
      } else {
        voiceProvider = "openai";
        avatarProvider = "liveavatar";
      }
    }

    if (!voiceProvider || !avatarProvider) return null;
    if (
      voiceProvider !== "openai" &&
      voiceProvider !== "gemini" &&
      voiceProvider !== "elevenlabs" &&
      voiceProvider !== "tavus"
    ) {
      return null;
    }
    if (avatarProvider !== "liveavatar" && avatarProvider !== "tavus" && avatarProvider !== "none") return null;
    engine = deriveLabEngine({ voiceProvider, avatarProvider });

    const avatarId =
      (typeof parsed.avatarId === "string" && parsed.avatarId) ||
      (typeof parsed.faceId === "string" && parsed.faceId) ||
      null;

    return {
      engine,
      voiceProvider,
      voiceId: typeof parsed.voiceId === "string" && parsed.voiceId ? parsed.voiceId : null,
      avatarProvider,
      avatarId,
      faceId: avatarProvider === "tavus" ? avatarId : null,
      at,
    };
  } catch {
    return null;
  }
}

export function isLabEngine(value: string): value is LabEngineId {
  return LAB_ENGINES.some((e) => e.id === value);
}
