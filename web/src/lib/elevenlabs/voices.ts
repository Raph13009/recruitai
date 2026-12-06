/** Curated ElevenLabs voices for the Lab (2F + 2M + personal clone). */
export const LAB_ELEVENLABS_VOICES = [
  {
    id: "XrExE9yKIg1WjnnlVkGX",
    name: "Matilda",
    gender: "f" as const,
    tone: "professionnelle, claire",
  },
  {
    // Workspace voice_id (not the slug "bella" — Realtime rejects that name).
    id: "hpp4J3VqNfWAUOO0d1Us",
    name: "Bella",
    gender: "f" as const,
    tone: "chaleureuse, dynamique",
  },
  {
    id: "JBFqnCBsd6RMkjVDRZzb",
    name: "George",
    gender: "m" as const,
    tone: "chaleureux, narratif",
  },
  {
    id: "onwK4e9ZLuTAKqWW03F9",
    name: "Daniel",
    gender: "m" as const,
    tone: "posé, radio",
  },
  {
    id: "hM0Wfdna4EFyU9JwdQCc",
    name: "Raphael",
    gender: "m" as const,
    tone: "clone personnel",
    personal: true,
  },
] as const;

export type LabElevenLabsVoiceId = (typeof LAB_ELEVENLABS_VOICES)[number]["id"];

/** Old Lab typo for Bella — remap so saved prefs still mint. */
const VOICE_ID_ALIASES: Record<string, string> = {
  hpp4J3VqNfWAUOO0d1kS: "hpp4J3VqNfWAUOO0d1Us",
};

export function resolveLabElevenLabsVoice(voiceId: string | null | undefined): string {
  const raw = (voiceId ?? "").trim();
  const id = VOICE_ID_ALIASES[raw] ?? raw;
  if (id && LAB_ELEVENLABS_VOICES.some((v) => v.id === id)) return id;
  return LAB_ELEVENLABS_VOICES[0].id;
}
