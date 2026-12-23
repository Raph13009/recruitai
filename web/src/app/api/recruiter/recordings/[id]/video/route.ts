import { fail, handleError, recruiterOr401 } from "@/lib/api";
import { getRecording } from "@/lib/db/replay";
import { isPlayable } from "@/lib/recording/moments";
import { replayStorage, videoKey } from "@/lib/recording/storage";

const LINK_SECONDS = 60 * 60;

/** Sends a recruiter of the agency to a private link to the video. */
export async function GET(_req: Request, ctx: RouteContext<"/api/recruiter/recordings/[id]/video">) {
  const auth = await recruiterOr401();
  if ("error" in auth) return auth.error;
  const { id } = await ctx.params;
  try {
    const recording = await getRecording(id);
    const storage = replayStorage();
    if (!storage || !recording || recording.agency_id !== auth.recruiter.agency.id || !isPlayable(recording)) {
      return fail("Vidéo introuvable.", 404);
    }
    return new Response(null, {
      status: 302,
      headers: {
        Location: await storage.playbackUrl(videoKey(recording), LINK_SECONDS),
        "Cache-Control": "private, no-store",
      },
    });
  } catch (err) {
    return handleError(err);
  }
}
