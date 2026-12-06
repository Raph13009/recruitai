import { base64ToBytes, bytesToBase64 } from "@/lib/client/audio";

/** Linear resample of PCM16 mono base64 (e.g. mic 16 kHz → OpenAI 24 kHz). */
export function resamplePcm16Base64(b64: string, fromRate: number, toRate: number): string {
  if (fromRate === toRate) return b64;
  const bytes = base64ToBytes(b64);
  const input = new Int16Array(bytes.buffer, bytes.byteOffset, Math.floor(bytes.byteLength / 2));
  if (input.length < 2) return b64;
  const ratio = toRate / fromRate;
  const outLen = Math.max(1, Math.floor(input.length * ratio));
  const out = new Int16Array(outLen);
  for (let i = 0; i < outLen; i++) {
    const src = i / ratio;
    const i0 = Math.min(input.length - 1, Math.floor(src));
    const i1 = Math.min(input.length - 1, i0 + 1);
    const t = src - i0;
    out[i] = (input[i0] * (1 - t) + input[i1] * t) | 0;
  }
  return bytesToBase64(new Uint8Array(out.buffer, out.byteOffset, out.byteLength));
}
