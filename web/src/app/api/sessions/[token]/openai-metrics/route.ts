import { z } from "zod";
import { fail, readJson } from "@/lib/api";
import { getSessionByToken } from "@/lib/db";
import { env } from "@/lib/env";
import { recordCost, recordLatency } from "@/lib/openai/metrics";
import { costUsdFromUsage } from "@/lib/openai/pricing";

const bodySchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("latency"),
    provider: z.enum(["openai", "gemini"]).default("openai"),
    latency_ms: z.number().finite().min(0).max(60_000),
  }),
  z.object({
    kind: z.literal("usage"),
    usage: z.record(z.string(), z.number()),
  }),
  z.object({
    kind: z.literal("cost"),
    usd: z.number().finite().min(0),
  }),
  z.object({
    kind: z.literal("release_reserve"),
  }),
]);

/** Local-only metrics sink for OpenAI Realtime experiments (latency + usage cost). */
export async function POST(req: Request, ctx: { params: Promise<{ token: string }> }) {
  if (env.isProduction()) return fail("Métriques OpenAI désactivées en production.", 403);
  const { token } = await ctx.params;
  const session = await getSessionByToken(token);
  if (!session) return fail("Lien d'entretien invalide.", 404);

  const body = await readJson(req, bodySchema);
  if ("error" in body) return body.error;

  if (body.data.kind === "latency") {
    await recordLatency({
      at: new Date().toISOString(),
      session_token: token,
      provider: body.data.provider,
      latency_ms: body.data.latency_ms,
    });
    return Response.json({ ok: true });
  }

  if (body.data.kind === "usage") {
    const usd = costUsdFromUsage(body.data.usage);
    await recordCost({
      at: new Date().toISOString(),
      session_token: token,
      provider: "openai",
      usd,
      usage: body.data.usage,
    });
    return Response.json({ ok: true, usd });
  }

  if (body.data.kind === "release_reserve") {
    return Response.json({ ok: true });
  }

  await recordCost({
    at: new Date().toISOString(),
    session_token: token,
    provider: "openai",
    usd: body.data.usd,
  });
  return Response.json({ ok: true });
}
