import "server-only";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { env } from "@/lib/env";

/** Optional local spend ledger (no hard cap). Kept for Fideliance cost reporting only. */
type BudgetState = {
  spent_usd: number;
  reserved_usd: number;
  updated_at: string;
  entries: { at: string; usd: number; note: string }[];
};

const DEFAULT: BudgetState = { spent_usd: 0, reserved_usd: 0, updated_at: new Date(0).toISOString(), entries: [] };

function budgetPath(): string {
  const base = process.env.VERCEL ? "/tmp/recruitai" : path.join(process.cwd(), ".data");
  return path.join(base, "openai-realtime-budget.json");
}

async function load(): Promise<BudgetState> {
  try {
    const raw = await readFile(budgetPath(), "utf8");
    const parsed = JSON.parse(raw) as BudgetState;
    return {
      spent_usd: Number(parsed.spent_usd) || 0,
      reserved_usd: Number(parsed.reserved_usd) || 0,
      updated_at: parsed.updated_at || DEFAULT.updated_at,
      entries: Array.isArray(parsed.entries) ? parsed.entries : [],
    };
  } catch {
    return { ...DEFAULT, entries: [] };
  }
}

async function save(state: BudgetState): Promise<void> {
  await mkdir(path.dirname(budgetPath()), { recursive: true });
  state.updated_at = new Date().toISOString();
  await writeFile(budgetPath(), JSON.stringify(state, null, 2), "utf8");
}

export async function budgetSnapshot(): Promise<{
  limit_usd: null;
  spent_usd: number;
  reserved_usd: number;
  remaining_usd: null;
  controllable: boolean;
}> {
  const state = await load();
  return {
    limit_usd: null,
    spent_usd: state.spent_usd,
    reserved_usd: state.reserved_usd,
    remaining_usd: null,
    controllable: Boolean(env.openaiApiKey()) && !env.isProduction(),
  };
}

/** No-op reserve (cap removed). Always succeeds. */
export async function reserveBudget(_usd: number, _note: string): Promise<boolean> {
  return true;
}

export async function releaseReservation(_usd: number, _note: string): Promise<void> {
  // Cap removed — nothing to release.
}

/** Record real spend for local reporting (no refusal). */
export async function commitSpend(usd: number, note: string, fromReservation = 0): Promise<void> {
  if (usd <= 0 && fromReservation <= 0) return;
  const state = await load();
  if (fromReservation > 0) state.reserved_usd = Math.max(0, state.reserved_usd - fromReservation);
  state.spent_usd += Math.max(0, usd);
  state.entries.push({ at: new Date().toISOString(), usd, note: `spend:${note}` });
  await save(state);
}

/** Allow OpenAI Realtime locally when a key is present (production stays blocked). */
export async function assertRealtimeSpendAllowed(_minReserveUsd: number): Promise<
  { ok: true } | { ok: false; error: string }
> {
  if (env.isProduction()) {
    return { ok: false, error: "OpenAI Realtime est désactivé en production." };
  }
  if (!env.openaiApiKey()) {
    return { ok: false, error: "OPENAI_API_KEY manquant." };
  }
  return { ok: true };
}
