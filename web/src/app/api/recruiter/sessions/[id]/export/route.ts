import { fail, recruiterOr401 } from "@/lib/api";
import { getSession, getTranscript, listReports } from "@/lib/db";
import { listReviews } from "@/lib/db/replay";
import {
  buildInterviewCsv,
  buildInterviewExport,
  buildInterviewPdf,
  exportFilename,
  fileDownload,
  jsonDownload,
  parseExportFormat,
} from "@/lib/interview/export";

/** One interview of the agency as JSON, PDF or CSV (Excel-friendly). */
export async function GET(req: Request, ctx: RouteContext<"/api/recruiter/sessions/[id]/export">) {
  const auth = await recruiterOr401();
  if ("error" in auth) return auth.error;
  const { id } = await ctx.params;
  const session = await getSession(auth.recruiter.agency.id, id);
  if (!session) return fail("Entretien introuvable.", 404);
  const [reports, transcript, reviews] = await Promise.all([
    listReports(session.id), getTranscript(session.id), listReviews(session.id),
  ]);
  const data = { session, reports, transcript, reviews };
  const format = parseExportFormat(new URL(req.url).searchParams.get("format"));
  const filename = exportFilename(session, format);

  if (format === "pdf") {
    return fileDownload(buildInterviewPdf(data), filename, "application/pdf");
  }
  if (format === "csv") {
    return fileDownload(buildInterviewCsv(data), filename, "text/csv; charset=utf-8");
  }
  return jsonDownload(buildInterviewExport({ ...data, audience: "recruiter" }), filename);
}
