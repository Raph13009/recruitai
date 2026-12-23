import { after } from "next/server";
import { z } from "zod";
import { handleError, readJson } from "@/lib/api";
import { assembleRecording, finishRecording } from "@/lib/recording/service";

export const maxDuration = 300;

const bodySchema = z.object({ incomplete: z.boolean() });

/** Closes a recording part, then assembles its video after the response. */
export async function POST(req: Request, ctx: RouteContext<"/api/sessions/[token]/recording/[id]/finish">) {
  const { token, id } = await ctx.params;
  const body = await readJson(req, bodySchema);
  if ("error" in body) return body.error;
  try {
    const finished = await finishRecording(token, id, body.data.incomplete);
    if (finished) {
      after(() => assembleRecording(id).catch((err) => console.error("[recordings] will retry", { id, err })));
    }
    return Response.json({ ok: finished });
  } catch (err) {
    return handleError(err);
  }
}
