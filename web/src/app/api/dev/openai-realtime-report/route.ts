import { fail } from "@/lib/api";
import { env } from "@/lib/env";
import { budgetSnapshot } from "@/lib/openai/budget";
import { summarizeMetrics } from "@/lib/openai/metrics";
import { estimateTenMinuteInterviewUsd, REALTIME_MINI_PRICES } from "@/lib/openai/pricing";
import { OPENAI_REALTIME_MODEL } from "@/lib/openai/realtime-session";

/** Local-only summary for Fideliance prep (latency, cost, budget). */
export async function GET() {
  if (env.isProduction()) return fail("Rapport OpenAI désactivé en production.", 403);
  const [openai, gemini, budget] = await Promise.all([
    summarizeMetrics("openai"),
    summarizeMetrics("gemini"),
    budgetSnapshot(),
  ]);
  const tenMin = estimateTenMinuteInterviewUsd();
  return Response.json({
    model: OPENAI_REALTIME_MODEL,
    transport: "websocket_pcm16_24khz",
    liveavatar: {
      compatible: true,
      reason:
        "LiveAvatar Lite agent.speak expects base64 PCM16 24 kHz mono — same as OpenAI Realtime audio/pcm rate 24000. WebRTC Opus tracks are not used because they are not agent.speak-compatible without a decode bridge.",
    },
    pricing_per_m_tokens_usd: REALTIME_MINI_PRICES,
    estimate_10_min_interview_usd: Number(tenMin.toFixed(4)),
    budget,
    openai_metrics: openai,
    gemini_metrics: gemini,
    recommendation:
      openai.latency.n >= 3
        ? openai.latency.avg_ms !== null && openai.latency.avg_ms <= 900
          ? "OpenAI Realtime looks snappier for Fideliance — keep Gemini as production fallback."
          : "Latency not clearly better than Gemini yet — keep Gemini for the Fideliance demo unless more samples improve."
        : "Not enough OpenAI samples yet — add OPENAI_API_KEY + INTERVIEW_VOICE_PROVIDER=openai locally, run 3 short interviews under the $3 cap, then re-check this report.",
  });
}
