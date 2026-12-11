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
    id: "k95HgrXsz0gsDRd9c0I3",
    ttsProvider: "elevenlabs" as const,
    name: "Camille RH",
    gender: "f" as const,
    label: "ElevenLabs · Camille RH · femme FR",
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

/** Old Matilda / George / Bella / Daniel → Camille RH. */
const LEGACY_ELEVENLABS_VOICE_IDS: Record<string, string> = {
  XrExE9yKIg1WjnnlVkGX: "k95HgrXsz0gsDRd9c0I3",
  JBFqnCBsd6RMkjVDRZzb: "k95HgrXsz0gsDRd9c0I3",
  hpp4J3VqNfWAUOO0d1Us: "k95HgrXsz0gsDRd9c0I3",
  hpp4J3VqNfWAUOO0d1kS: "k95HgrXsz0gsDRd9c0I3",
  onwK4e9ZLuTAKqWW03F9: "k95HgrXsz0gsDRd9c0I3",
};

export function findLabPipecatVoice(voiceId: string | null | undefined) {
  const raw = (voiceId ?? "").trim();
  const id = LEGACY_ELEVENLABS_VOICE_IDS[raw] ?? raw;
  return LAB_PIPECAT_VOICES.find((v) => v.id === id) ?? LAB_PIPECAT_VOICES[0];
}

export function normalizeLabSttProvider(value: string | null | undefined): LabSttProvider {
  return value === "deepgram" ? "deepgram" : "openai";
}
