import "server-only";
import { env, requireEnv } from "@/lib/env";
import { resolveOpenAiVoice } from "@/lib/interview/openai-voices";

/** Short French TTS sample with an OpenAI Realtime voice name (via gpt-4o-mini-tts). */
export async function synthesizeOpenAiVoicePreview(
  voice: string,
  persona: string,
): Promise<{ mimeType: string; audioBase64: string }> {
  const apiKey = requireEnv(env.openaiApiKey(), "OPENAI_API_KEY");
  const voiceId = resolveOpenAiVoice(voice);
  const name = persona.trim() || "Camille";
  const input = `Bonjour, je suis ${name}, votre assistante de recrutement. Enchantée de vous parler.`;

  const res = await fetch("https://api.openai.com/v1/audio/speech", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: "gpt-4o-mini-tts",
      voice: voiceId,
      input,
      // Guide TTS toward metropolitan French (preview only; Realtime uses session instructions).
      instructions:
        "Parle en français de France, accent métropolitain natif, sans accent américain. Débit vif et naturel.",
      response_format: "mp3",
      speed: 1,
    }),
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
    throw new Error(err.error?.message ?? `OpenAI TTS HTTP ${res.status}`);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  return { mimeType: "audio/mpeg", audioBase64: buf.toString("base64") };
}
