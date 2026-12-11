import "server-only";
import { env, requireEnv } from "@/lib/env";

const API = "https://tavusapi.com";

export class TavusApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
  ) {
    super(message);
  }
}

export function isTavusQuotaError(err: unknown): boolean {
  if (!(err instanceof TavusApiError)) {
    const msg = err instanceof Error ? err.message : String(err);
    return /conversation minutes|quota_exhausted|upgrade your plan/i.test(msg);
  }
  return (
    err.code === "quota_exhausted" ||
    err.status === 402 ||
    /conversation minutes|quota_exhausted|upgrade your plan/i.test(err.message)
  );
}

async function tavusFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const key = requireEnv(env.tavusApiKey(), "TAVUS_API_KEY");
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: {
      "x-api-key": key,
      "Content-Type": "application/json",
      ...init?.headers,
    },
    cache: "no-store",
  });
  const body = (await res.json().catch(() => ({}))) as T & {
    error?: string;
    message?: string;
    code?: string;
  };
  if (!res.ok) {
    throw new TavusApiError(
      body.error ?? body.message ?? `Tavus HTTP ${res.status}`,
      res.status,
      body.code,
    );
  }
  return body;
}

export type TavusFace = {
  face_id: string;
  face_name: string;
  status?: string;
  thumbnail_image_url?: string | null;
  thumbnail_video_url?: string | null;
  model_name?: string;
  default_voice_id?: string | null;
};

export type TavusConversation = {
  conversation_id: string;
  conversation_name?: string;
  conversation_url: string;
  room_url?: string;
  status: string;
  meeting_token?: string;
};

export async function listFaces(opts: { faceType?: "system" | "user"; limit?: number } = {}): Promise<TavusFace[]> {
  const params = new URLSearchParams();
  if (opts.faceType) params.set("face_type", opts.faceType);
  params.set("limit", String(opts.limit ?? 50));
  const data = await tavusFetch<{ data?: TavusFace[] }>(`/v2/faces?${params}`);
  return (data.data ?? []).filter((f) => !f.status || f.status === "completed");
}

export async function createPal(body: Record<string, unknown>): Promise<{ pal_id: string }> {
  return tavusFetch("/v2/pals", { method: "POST", body: JSON.stringify(body) });
}

export async function listPals(): Promise<{ pal_id: string; pal_name: string; pipeline_mode?: string }[]> {
  const data = await tavusFetch<{ data?: { pal_id: string; pal_name: string; pipeline_mode?: string }[] }>("/v2/pals?limit=50");
  return data.data ?? [];
}

export async function patchPal(palId: string, ops: { op: string; path: string; value: unknown }[]): Promise<void> {
  await tavusFetch(`/v2/pals/${palId}`, {
    method: "PATCH",
    body: JSON.stringify(ops),
  });
}

export async function createConversation(body: Record<string, unknown>): Promise<TavusConversation> {
  return tavusFetch("/v2/conversations", { method: "POST", body: JSON.stringify(body) });
}

export async function endConversation(conversationId: string): Promise<void> {
  await tavusFetch(`/v2/conversations/${conversationId}/end`, { method: "POST" }).catch(() => undefined);
}

export async function sendAppMessage(conversationId: string, message: Record<string, unknown>): Promise<void> {
  await tavusFetch(`/v2/conversations/${conversationId}/app-messages`, {
    method: "POST",
    body: JSON.stringify(message),
  });
}
