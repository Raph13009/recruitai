/** Curated ElevenLabs voices for the Lab (RH FR + personal clone). */
export const LAB_ELEVENLABS_VOICES = [
  {
    id: "k95HgrXsz0gsDRd9c0I3",
    name: "Camille RH",
    gender: "f" as const,
    tone: "RH française, accent FR, professionnelle",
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

/** Legacy Lab voice IDs → Camille RH (saved prefs / cookies). */
const VOICE_ID_ALIASES: Record<string, string> = {
  hpp4J3VqNfWAUOO0d1kS: "k95HgrXsz0gsDRd9c0I3",
  hpp4J3VqNfWAUOO0d1Us: "k95HgrXsz0gsDRd9c0I3",
  XrExE9yKIg1WjnnlVkGX: "k95HgrXsz0gsDRd9c0I3",
  JBFqnCBsd6RMkjVDRZzb: "k95HgrXsz0gsDRd9c0I3",
  onwK4e9ZLuTAKqWW03F9: "k95HgrXsz0gsDRd9c0I3",
};

export function resolveLabElevenLabsVoice(voiceId: string | null | undefined): string {
  const raw = (voiceId ?? "").trim();
  const id = VOICE_ID_ALIASES[raw] ?? raw;
  if (id && LAB_ELEVENLABS_VOICES.some((v) => v.id === id)) return id;
  return LAB_ELEVENLABS_VOICES[0].id;
}
