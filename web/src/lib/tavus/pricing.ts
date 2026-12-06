/**
 * Estimated Tavus CVI spend (public list pricing as of docs).
 * Not a live quote — qualitative planning only until the account dashboard confirms remaining minutes.
 */
export const TAVUS_ESTIMATE = {
  /** Rough USD per concurrent conversation-minute on typical starter/growth plans (varies by plan). */
  usdPerMinuteLow: 0.2,
  usdPerMinuteHigh: 0.45,
  notes: [
    "Les minutes gratuites d’essai (starter kit / free tier) doivent être consommées en premier.",
    "test_mode=true crée une conversation sans joindre le PAL (0 coût) — réservé aux tests API.",
    "Ne pas activer l’enregistrement ni la perception (Raven) pour les essais RecruitAI.",
  ],
} as const;

export function estimateTavusUsd(minutes: number): { low: number; high: number } {
  const m = Math.max(0, minutes);
  return {
    low: Number((m * TAVUS_ESTIMATE.usdPerMinuteLow).toFixed(2)),
    high: Number((m * TAVUS_ESTIMATE.usdPerMinuteHigh).toFixed(2)),
  };
}
