import { LAB_SESSION_TOKEN } from "@/lib/lab/config";

/** Session-scoped API path. Lab uses `/api/lab/...` (ephemeral); real interviews use `/api/sessions/:token/...`. */
export function sessionApi(token: string, path: string): string {
  const clean = path.replace(/^\//, "");
  if (token === LAB_SESSION_TOKEN) return `/api/lab/${clean}`;
  return `/api/sessions/${token}/${clean}`;
}
