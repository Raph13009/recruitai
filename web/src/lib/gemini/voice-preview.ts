import { GoogleGenAI, Modality } from "@google/genai";
import { env, requireEnv } from "@/lib/env";

/** Fast TTS path for settings previews (Live interview still uses GEMINI_LIVE_MODEL). */
const TTS_MODEL = "gemini-3.8-flash-lite-tts";
const SAMPLE_RATE = 24_000;

/** Wrap raw PCM16 LE mono as a WAV blob the browser can play with Audio(). */
function pcm16ToWav(pcm: Uint8Array, sampleRate: number): Uint8Array {
  const dataSize = pcm.byteLength;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);
  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
  };
  writeStr(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, dataSize, true);
  new Uint8Array(buffer, 44).set(pcm);
  return new Uint8Array(buffer);
}

function rateFromMime(mime: string | undefined): number {
  const m = mime?.match(/rate=(\d+)/i);
  return m ? Number(m[1]) : SAMPLE_RATE;
}

function isWav(mime: string | undefined): boolean {
  return Boolean(mime?.toLowerCase().includes("wav") || mime?.toLowerCase().includes("wave"));
}

/** Short French line spoken with a Gemini prebuilt voice (same names as Live). */
export async function synthesizeVoicePreview(voice: string, persona: string): Promise<{ mimeType: string; audioBase64: string }> {
  const apiKey = requireEnv(env.geminiApiKey(), "GEMINI_API_KEY");
  const name = persona.trim().replace(/\s+/g, " ").slice(0, 30) || "Camille";
  const ai = new GoogleGenAI({ apiKey });

  const response = await ai.models.generateContent({
    model: TTS_MODEL,
    // TTS models speak the prompt text itself — no English instructions, or they get read aloud.
    // Put the name first so it is not dropped / replaced by a default.
    contents: `Bonjour, voici un aperçu de ma voix, je suis ${name}.`,
    config: {
      responseModalities: [Modality.AUDIO],
      speechConfig: {
        languageCode: "fr-FR",
        voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } },
      },
    },
  });

  const part = response.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data);
  const raw = part?.inlineData?.data;
  const mime = part?.inlineData?.mimeType;
  if (!raw) throw new Error("Aperçu vocal indisponible.");

  if (isWav(mime)) {
    return { mimeType: "audio/wav", audioBase64: raw };
  }

  const pcm = Buffer.from(raw, "base64");
  const wav = pcm16ToWav(new Uint8Array(pcm), rateFromMime(mime));
  return { mimeType: "audio/wav", audioBase64: Buffer.from(wav).toString("base64") };
}
