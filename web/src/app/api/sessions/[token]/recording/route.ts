import { z } from "zod";
import { fail, handleError, readJson } from "@/lib/api";
import { startRecording } from "@/lib/recording/service";

const bodySchema = z.object({ mime_type: z.enum(["video/mp4", "video/webm"]) });

/** Opens a recording part and returns its upload links. */
export async function POST(req: Request, ctx: RouteContext<"/api/sessions/[token]/recording">) {
  const { token } = await ctx.params;
  const body = await readJson(req, bodySchema);
  if ("error" in body) return body.error;
  try {
    const started = await startRecording(token, body.data.mime_type);
    return "error" in started ? fail(started.error, started.status) : Response.json(started);
  } catch (err) {
    return handleError(err);
  }
}
