import "server-only";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

export type LatencySample = {
  at: string;
  session_token: string;
  provider: "openai" | "gemini";
  /** ms from candidate speech stop (or text send) to first audible agent audio chunk. */
  latency_ms: number;
};

export type CostSample = {
  at: string;
  session_token: string;
  provider: "openai";
  usd: number;
  usage?: Record<string, number>;
};

type MetricsFile = {
  latencies: LatencySample[];
  costs: CostSample[];
};

const EMPTY: MetricsFile = { latencies: [], costs: [] };

function metricsPath(): string {
  const base = process.env.VERCEL ? "/tmp/recruitai" : path.join(process.cwd(), ".data");
  return path.join(base, "openai-realtime-metrics.json");
}

async function load(): Promise<MetricsFile> {
  try {
    const raw = await readFile(metricsPath(), "utf8");
    const parsed = JSON.parse(raw) as MetricsFile;
    return {
      latencies: Array.isArray(parsed.latencies) ? parsed.latencies : [],
      costs: Array.isArray(parsed.costs) ? parsed.costs : [],
    };
  } catch {
    return { latencies: [], costs: [] };
  }
}

async function save(data: MetricsFile): Promise<void> {
  await mkdir(path.dirname(metricsPath()), { recursive: true });
  await writeFile(metricsPath(), JSON.stringify(data, null, 2), "utf8");
}

export async function recordLatency(sample: LatencySample): Promise<void> {
  const data = await load();
  data.latencies.push(sample);
  await save(data);
}

export async function recordCost(sample: CostSample): Promise<void> {
  const data = await load();
  data.costs.push(sample);
  await save(data);
}

function percentile(sorted: number[], p: number): number | null {
  if (!sorted.length) return null;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx] ?? null;
}

export async function summarizeMetrics(provider?: "openai" | "gemini"): Promise<{
  latency: { n: number; avg_ms: number | null; p50_ms: number | null; p95_ms: number | null };
  cost: { n: number; total_usd: number; avg_usd: number | null };
}> {
  const data = await load();
  const lat = data.latencies
    .filter((s) => !provider || s.provider === provider)
    .map((s) => s.latency_ms)
    .filter((n) => Number.isFinite(n) && n >= 0)
    .sort((a, b) => a - b);
  const costs = data.costs.filter((s) => !provider || s.provider === provider);
  const total = costs.reduce((a, c) => a + (c.usd || 0), 0);
  const avgLat = lat.length ? lat.reduce((a, b) => a + b, 0) / lat.length : null;
  return {
    latency: {
      n: lat.length,
      avg_ms: avgLat === null ? null : Math.round(avgLat),
      p50_ms: percentile(lat, 50) === null ? null : Math.round(percentile(lat, 50)!),
      p95_ms: percentile(lat, 95) === null ? null : Math.round(percentile(lat, 95)!),
    },
    cost: {
      n: costs.length,
      total_usd: Number(total.toFixed(6)),
      avg_usd: costs.length ? Number((total / costs.length).toFixed(6)) : null,
    },
  };
}
