import type { VoiceGender, VoiceOption } from "@/lib/interview/voices";

/** Built-in OpenAI Realtime voices (GA). */
export const OPENAI_VOICES: VoiceOption[] = [
  { id: "coral", gender: "f", tone: "Chaleureuse" },
  { id: "shimmer", gender: "f", tone: "Claire" },
  { id: "verse", gender: "f", tone: "Expressive" },
  { id: "ballad", gender: "f", tone: "Douce" },
  { id: "alloy", gender: "m", tone: "Neutre" },
  { id: "ash", gender: "m", tone: "Posée" },
  { id: "echo", gender: "m", tone: "Profonde" },
  { id: "sage", gender: "m", tone: "Calme" },
];

const OPENAI_IDS = new Set(OPENAI_VOICES.map((v) => v.id));

export function isOpenAiVoice(voice: string): boolean {
  return OPENAI_IDS.has(voice.toLowerCase());
}

export function openaiVoiceGender(voice: string): VoiceGender | null {
  return OPENAI_VOICES.find((v) => v.id === voice.toLowerCase())?.gender ?? null;
}

/** Prefer an explicit OpenAI voice id; otherwise map a Gemini voice name. */
export function resolveOpenAiVoice(voice: string): string {
  const lower = voice.trim().toLowerCase();
  if (OPENAI_IDS.has(lower)) return lower;
  const fromGemini: Record<string, string> = {
    Aoede: "shimmer",
    Kore: "coral",
    Leda: "verse",
    Zephyr: "ballad",
    Puck: "alloy",
    Charon: "ash",
    Orus: "echo",
    Fenrir: "sage",
  };
  return fromGemini[voice] ?? "coral";
}
