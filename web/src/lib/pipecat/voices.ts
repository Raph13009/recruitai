/** Curated Lab voices for Pipecat orchestration (audio only). */
export const LAB_PIPECAT_VOICES = [
  {
    id: "marin",
    ttsProvider: "openai" as const,
    name: "Marin",
    gender: "f" as const,
    label: "OpenAI · Marin · femme",
  },
  {
    id: "ash",
    ttsProvider: "openai" as const,
    name: "Ash",
    gender: "m" as const,
    label: "OpenAI · Ash · homme",
  },
  {
    id: "XrExE9yKIg1WjnnlVkGX",
    ttsProvider: "elevenlabs" as const,
    name: "Matilda",
    gender: "f" as const,
    label: "ElevenLabs · Matilda · femme",
  },
  {
    id: "JBFqnCBsd6RMkjVDRZzb",
    ttsProvider: "elevenlabs" as const,
    name: "George",
    gender: "m" as const,
    label: "ElevenLabs · George · homme",
  },
  {
    id: "hM0Wfdna4EFyU9JwdQCc",
    ttsProvider: "elevenlabs" as const,
    name: "Raphael",
    gender: "m" as const,
    label: "ElevenLabs · Raphael · clone",
    personal: true as const,
  },
] as const;

export type LabPipecatVoiceId = (typeof LAB_PIPECAT_VOICES)[number]["id"];
export type LabTtsProvider = (typeof LAB_PIPECAT_VOICES)[number]["ttsProvider"];
export type LabSttProvider = "openai" | "deepgram";

export const LAB_STT_OPTIONS = [
  {
    id: "openai" as const,
    title: "OpenAI STT",
    hint: "Realtime Whisper (déjà testé)",
  },
  {
    id: "deepgram" as const,
    title: "Deepgram STT",
    hint: "STT du quickstart officiel",
  },
] as const;

export function findLabPipecatVoice(voiceId: string | null | undefined) {
  const id = (voiceId ?? "").trim();
  return LAB_PIPECAT_VOICES.find((v) => v.id === id) ?? LAB_PIPECAT_VOICES[0];
}

export function normalizeLabSttProvider(value: string | null | undefined): LabSttProvider {
  return value === "deepgram" ? "deepgram" : "openai";
}
