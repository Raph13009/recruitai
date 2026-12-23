import { z } from "zod";
import { handleError, readJson } from "@/lib/api";
import { beginRecording } from "@/lib/recording/service";

const bodySchema = z.object({ started_at: z.iso.datetime() });

/** Notes when the recording really started. */
export async function POST(req: Request, ctx: RouteContext<"/api/sessions/[token]/recording/[id]/begin">) {
  const { token, id } = await ctx.params;
  const body = await readJson(req, bodySchema);
  if ("error" in body) return body.error;
  try {
    return Response.json({ ok: await beginRecording(token, id, body.data.started_at) });
  } catch (err) {
    return handleError(err);
  }
}
