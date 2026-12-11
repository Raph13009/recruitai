import "server-only";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { createPal, listPals, patchPal } from "@/lib/tavus/client";
import { env } from "@/lib/env";

const FULL_NAME = "RecruitAI Interviewer FR";
const ECHO_NAME = "RecruitAI Echo Avatar";

type PalCache = { full_pal_id?: string; echo_pal_id?: string; updated_at?: string };

/** Writable cache dir: /tmp on Vercel (read-only /var/task), else local .data. */
function cachePath() {
  const base = process.env.VERCEL ? "/tmp/recruitai" : path.join(process.cwd(), ".data");
  return path.join(base, "tavus-pals.json");
}

async function loadCache(): Promise<PalCache> {
  try {
    return JSON.parse(await readFile(cachePath(), "utf8")) as PalCache;
  } catch {
    return {};
  }
}

async function saveCache(cache: PalCache) {
  try {
    await mkdir(path.dirname(cachePath()), { recursive: true });
    await writeFile(
      cachePath(),
      JSON.stringify({ ...cache, updated_at: new Date().toISOString() }, null, 2),
    );
  } catch (err) {
    // Never fail the interview if the filesystem is read-only — PALs stay on Tavus / env.
    console.warn("[tavus/pals] cache write skipped", err instanceof Error ? err.message : err);
  }
}

/**
 * Ensure Full + Echo PALs exist. Creating PALs does not start a billed conversation.
 * Tavus rejects emotion_recognition "off" — omit perception or use limited/auto/full only.
 */
export async function ensureRecruitAiPals(systemPrompt: string): Promise<{ fullPalId: string; echoPalId: string }> {
  const fromEnvFull = env.tavusFullPalId();
  const fromEnvEcho = env.tavusEchoPalId();
  const cache = await loadCache();
  const existing = await listPals().catch(() => []);

  let fullPalId =
    fromEnvFull ||
    cache.full_pal_id ||
    existing.find((p) => p.pal_name === FULL_NAME)?.pal_id ||
    existing.find((p) => p.pal_name === `${FULL_NAME} v2`)?.pal_id;
  let echoPalId =
    fromEnvEcho ||
    cache.echo_pal_id ||
    existing.find((p) => p.pal_name === ECHO_NAME)?.pal_id ||
    existing.find((p) => p.pipeline_mode === "echo")?.pal_id;

  if (!fullPalId) {
    const defaultFaceId = env.tavusDefaultFaceId();
    const created = await createPal({
      pal_name: FULL_NAME,
      pipeline_mode: "full",
      system_prompt: systemPrompt.slice(0, 12_000),
      languages: ["fr"],
      disclosure_type: "always",
      default_face_id: defaultFaceId,
      // No perception layer: avoids invalid emotion_recognition values on create.
      layers: {
        tts: {
          tts_engine: "tavus-auto",
          tts_emotion_control: true,
        },
        conversational_flow: {
          turn_taking_patience: "medium",
          pal_interruptibility: "high",
        },
      },
    });
    fullPalId = created.pal_id;
  } else {
    await patchPal(fullPalId, [
      { op: "replace", path: "/system_prompt", value: systemPrompt.slice(0, 12_000) },
      { op: "replace", path: "/languages", value: ["fr"] },
    ]).catch(() => undefined);
  }

  if (!echoPalId) {
    const created = await createPal({
      pal_name: ECHO_NAME,
      pipeline_mode: "echo",
      default_face_id: env.tavusDefaultFaceId(),
    });
    echoPalId = created.pal_id;
  }

  await saveCache({ full_pal_id: fullPalId, echo_pal_id: echoPalId });
  return { fullPalId, echoPalId };
}
