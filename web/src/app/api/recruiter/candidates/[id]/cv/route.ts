import { z } from "zod";
import { recruiterOr401 } from "@/lib/api";
import { listCvs } from "@/lib/db/ats";
import { isMissingFile, replayStorage } from "@/lib/recording/storage";

/** The recruiter opens this address in a tab: the answer is a sentence to read. */
const message = (text: string, status: number) =>
  new Response(text, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });

/** The latest CV of a candidate of the agency, as the file that was imported. */
export async function GET(_req: Request, ctx: RouteContext<"/api/recruiter/candidates/[id]/cv">) {
  const auth = await recruiterOr401();
  if ("error" in auth) return auth.error;
  const { id } = await ctx.params;
  try {
    const [cv] = z.guid().safeParse(id).success ? await listCvs(auth.recruiter.agency.id, [id]) : [];
    const storage = replayStorage();
    if (!cv?.file_key || !storage) return message("Le fichier de ce CV est introuvable.", 404);
    return new Response(Buffer.from(await storage.get(cv.file_key)), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="cv.pdf"; filename*=UTF-8''${encodeURIComponent(cv.filename)}`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (err) {
    if (isMissingFile(err)) {
      return message("Le fichier de ce CV n’est plus disponible. Importez à nouveau le CV du candidat.", 404);
    }
    console.error("[cv] file not read", { candidate: id, err });
    return message("Le CV ne peut pas être ouvert pour le moment. Réessayez dans quelques minutes.", 502);
  }
}
