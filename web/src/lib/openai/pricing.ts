/** gpt-realtime-2.1-mini list prices (USD per 1M tokens), checked Dec 2026. */
export const REALTIME_MINI_PRICES = {
  text: { input: 0.6, cached: 0.06, output: 2.4 },
  audio: { input: 10, cached: 0.3, output: 20 },
  image: { input: 0.8, cached: 0.08 },
} as const;

export type UsageBucket = {
  input_text_tokens?: number;
  input_audio_tokens?: number;
  input_image_tokens?: number;
  input_cached_text_tokens?: number;
  input_cached_audio_tokens?: number;
  input_cached_image_tokens?: number;
  output_text_tokens?: number;
  output_audio_tokens?: number;
};

/** Cost in USD from a Realtime `response.done` / `rate_limits` usage object. */
export function costUsdFromUsage(usage: UsageBucket | null | undefined): number {
  if (!usage) return 0;
  const p = REALTIME_MINI_PRICES;
  const n = (v?: number) => Math.max(0, v ?? 0);
  return (
    (n(usage.input_text_tokens) * p.text.input +
      n(usage.input_cached_text_tokens) * p.text.cached +
      n(usage.output_text_tokens) * p.text.output +
      n(usage.input_audio_tokens) * p.audio.input +
      n(usage.input_cached_audio_tokens) * p.audio.cached +
      n(usage.output_audio_tokens) * p.audio.output +
      n(usage.input_image_tokens) * p.image.input +
      n(usage.input_cached_image_tokens) * p.image.cached) /
    1_000_000
  );
}

/**
 * Rough estimate for a 10-minute French interview (half talk time each).
 * OpenAI counts ~600 audio input tokens/min and ~1200 audio output tokens/min.
 */
export function estimateTenMinuteInterviewUsd(): number {
  const minutes = 10;
  const audioIn = 600 * minutes;
  const audioOut = 1200 * minutes;
  // Instructions + tools + transcripts: ~8k text in / 2k out over the session (order of magnitude).
  const textIn = 8_000;
  const textOut = 2_000;
  return costUsdFromUsage({
    input_audio_tokens: audioIn,
    output_audio_tokens: audioOut,
    input_text_tokens: textIn,
    output_text_tokens: textOut,
  });
}
