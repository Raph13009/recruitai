import { fail, recruiterOr401 } from "@/lib/api";
import { getReport, getSession, getTranscript } from "@/lib/db";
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
  const [report, transcript] = await Promise.all([getReport(session.id), getTranscript(session.id)]);
  const format = parseExportFormat(new URL(req.url).searchParams.get("format"));
  const filename = exportFilename(session, format);

  if (format === "pdf") {
    return fileDownload(buildInterviewPdf(session, report, transcript), filename, "application/pdf");
  }
  if (format === "csv") {
    return fileDownload(buildInterviewCsv(session, report, transcript), filename, "text/csv; charset=utf-8");
  }
  return jsonDownload(buildInterviewExport({ session, report, transcript, audience: "recruiter" }), filename);
}
