import type { InterviewSession, Report, TranscriptTurn } from "@/lib/db/types";
import { formatDateTime, formatDuration, formatEur } from "@/lib/format";
import type { InterviewReport, ReportFact } from "@/lib/interview/report";
import { formatFrDate, isIsoDate } from "@/lib/job";

// Raphaël's JSON export (266f6d7): session, factual report and transcript in one file.
// The candidate's copy leaves out what belongs to the agency (its internal label, internal ids).

export type ExportFormat = "json" | "pdf" | "csv";

/** The candidate's copy of the report: the recruiter's internal label is not part of it. */
export function candidateReport(content: InterviewReport): Partial<InterviewReport> {
  const shared: Partial<InterviewReport> = { ...content };
  delete shared.candidate_label;
  delete shared.session_id;
  return shared;
}

export function buildInterviewExport(input: {
  session: InterviewSession;
  report: Report | null;
  transcript: TranscriptTurn[];
  audience: "candidate" | "recruiter";
  now?: Date;
}) {
  const { session, report, transcript, audience } = input;
  const forAgency = audience === "recruiter";
  return {
    exported_at: (input.now ?? new Date()).toISOString(),
    session: {
      ...(forAgency ? { id: session.id, candidate_label: session.candidate_label } : {}),
      status: session.status,
      mode: session.mode,
      engine: session.engine,
      end_reason: session.end_reason,
      is_synthetic: session.is_synthetic,
      created_at: session.created_at,
      started_at: session.started_at,
      completed_at: session.completed_at,
      memory: session.memory,
    },
    report: report ? (forAgency ? report.content : candidateReport(report.content)) : null,
    transcript: transcript.map((t) => ({ seq: t.seq, role: t.role, text: t.text, created_at: t.created_at })),
  };
}

function factLine(items: ReportFact[] | ReportFact | null | undefined): string {
  if (!items) return "";
  const list = Array.isArray(items) ? items : [items];
  return list.map((f) => f.raw).filter(Boolean).join(" · ");
}

function reportPlainLines(session: InterviewSession, report: Report | null, transcript: TranscriptTurn[]): string[] {
  const c = report?.content;
  const duration =
    session.started_at && session.completed_at
      ? Math.max(0, (Date.parse(session.completed_at) - Date.parse(session.started_at)) / 1000)
      : c?.duration_seconds ?? null;
  const lines: string[] = [
    "Compte rendu d'entretien — Siveva / RecruitAI",
    "Aucun score, aucun classement, aucune recommandation d'embauche.",
    "",
    `Candidat : ${session.candidate_label}`,
    `Statut : ${session.status}`,
    `Créé le : ${formatDateTime(session.created_at)}`,
  ];
  if (session.completed_at) lines.push(`Terminé le : ${formatDateTime(session.completed_at)}`);
  if (duration !== null && Number.isFinite(duration)) lines.push(`Durée : ${formatDuration(duration)}`);
  if (c?.job) {
    lines.push(
      "",
      "Poste",
      `Agence : ${c.job.agency}`,
      `Intitulé : ${c.job.title}`,
      `Lieu : ${c.job.location}`,
      `Début : ${isIsoDate(c.job.start_date) ? formatFrDate(c.job.start_date) : c.job.start_date}`,
      `Horaires : ${c.job.working_hours.join(" / ")}`,
      `Salaire fiche : ${formatEur(c.job.salary_gross_hourly_eur)} brut/h`,
    );
  }
  lines.push("", "Déclarations du candidat");
  if (c) {
    lines.push(
      `Prénom : ${factLine(c.declared.name) || "—"}`,
      `Expérience : ${factLine(c.declared.experience_sector) || "—"}`,
      `Tâches : ${factLine(c.declared.experience_tasks) || "—"}`,
      `Disponibilité : ${factLine(c.declared.availability) || "—"}`,
      `Créneau : ${factLine(c.declared.shift_preference) || "—"}`,
      `Attente salariale : ${factLine(c.declared.salary_expectation) || "—"}`,
      `Questions du candidat : ${factLine(c.declared.candidate_questions) || "—"}`,
    );
    if (c.points_to_review.length) {
      lines.push("", "Points à relire");
      for (const p of c.points_to_review) lines.push(`- ${p}`);
    }
    if (c.not_collected.length) {
      lines.push("", `Non recueilli : ${c.not_collected.join(", ")}`);
    }
  } else {
    lines.push("Pas encore de compte rendu structuré.");
  }
  if (transcript.length) {
    lines.push("", "Transcription");
    for (const t of transcript) {
      const who = t.role === "agent" ? "IA" : t.role === "candidate" ? "Candidat" : t.role;
      lines.push(`[${who}] ${t.text}`);
    }
  }
  return lines;
}

/** CSV UTF-8 with BOM — opens cleanly in Excel. */
export function buildInterviewCsv(
  session: InterviewSession,
  report: Report | null,
  transcript: TranscriptTurn[],
): string {
  const c = report?.content;
  const rows: string[][] = [
    ["champ", "valeur"],
    ["candidat", session.candidate_label],
    ["statut", session.status],
    ["cree_le", session.created_at],
    ["termine_le", session.completed_at ?? ""],
    ["agence", c?.job.agency ?? ""],
    ["poste", c?.job.title ?? ""],
    ["lieu", c?.job.location ?? ""],
    ["prenom_declare", factLine(c?.declared.name)],
    ["experience", factLine(c?.declared.experience_sector)],
    ["taches", factLine(c?.declared.experience_tasks)],
    ["disponibilite", factLine(c?.declared.availability)],
    ["creneau", factLine(c?.declared.shift_preference)],
    ["attente_salariale", factLine(c?.declared.salary_expectation)],
    ["questions_candidat", factLine(c?.declared.candidate_questions)],
    ["points_a_relire", (c?.points_to_review ?? []).join(" | ")],
    ["non_recueilli", (c?.not_collected ?? []).join(" | ")],
  ];
  rows.push([], ["seq", "role", "texte", "horodatage"]);
  for (const t of transcript) {
    rows.push([String(t.seq), t.role, t.text, t.created_at]);
  }
  const escape = (cell: string) => `"${cell.replaceAll('"', '""')}"`;
  return `\uFEFF${rows.map((r) => r.map((c) => escape(c ?? "")).join(";")).join("\n")}`;
}

/** Minimal PDF (Helvetica + WinAnsi) for a readable compte rendu without extra deps. */
export function buildInterviewPdf(
  session: InterviewSession,
  report: Report | null,
  transcript: TranscriptTurn[],
): Uint8Array {
  const lines = reportPlainLines(session, report, transcript);
  const wrapped: string[] = [];
  for (const line of lines) {
    if (!line) {
      wrapped.push("");
      continue;
    }
    const words = line.split(/\s+/);
    let current = "";
    for (const w of words) {
      const next = current ? `${current} ${w}` : w;
      if (next.length > 92) {
        if (current) wrapped.push(current);
        current = w;
      } else {
        current = next;
      }
    }
    if (current) wrapped.push(current);
  }

  const linesPerPage = 52;
  const pages: string[][] = [];
  for (let i = 0; i < wrapped.length; i += linesPerPage) {
    pages.push(wrapped.slice(i, i + linesPerPage));
  }
  if (!pages.length) pages.push([""]);

  const fontObjNum = 3 + pages.length * 2;
  const pageObjs: string[] = [];
  const contentObjs: string[] = [];
  const kids: string[] = [];

  pages.forEach((pageLines, pageIndex) => {
    const pageObj = 3 + pageIndex * 2;
    const contentObj = pageObj + 1;
    kids.push(`${pageObj} 0 R`);
    pageObjs.push(
      `${pageObj} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents ${contentObj} 0 R /Resources << /Font << /F1 ${fontObjNum} 0 R >> >> >>\nendobj\n`,
    );
    const contentParts: string[] = ["BT", "/F1 11 Tf", "14 TL", "50 800 Td"];
    pageLines.forEach((line, i) => {
      if (i > 0) contentParts.push("T*");
      contentParts.push(`(${pdfEscape(toWinAnsi(line))}) Tj`);
    });
    contentParts.push("ET");
    const stream = contentParts.join("\n");
    contentObjs.push(
      `${contentObj} 0 obj\n<< /Length ${latin1Bytes(stream).length} >>\nstream\n${stream}\nendstream\nendobj\n`,
    );
  });

  const objects: string[] = [
    "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
    `2 0 obj\n<< /Type /Pages /Kids [${kids.join(" ")}] /Count ${pages.length} >>\nendobj\n`,
  ];
  for (let i = 0; i < pages.length; i++) {
    objects.push(pageObjs[i], contentObjs[i]);
  }
  objects.push(
    `${fontObjNum} 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n`,
  );

  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(latin1Bytes(pdf).length);
    pdf += obj;
  }
  const xrefAt = latin1Bytes(pdf).length;
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += "0000000000 65535 f \n";
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefAt}\n%%EOF\n`;
  return latin1Bytes(pdf);
}

function latin1Bytes(s: string): Uint8Array {
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i) & 0xff;
  return out;
}

function pdfEscape(s: string): string {
  return s.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

/** Map common French (and a few other) Unicode letters to WinAnsi single bytes. */
function toWinAnsi(input: string): string {
  let out = "";
  for (const ch of input) {
    const code = ch.codePointAt(0)!;
    if (code < 128) {
      out += ch;
      continue;
    }
    const mapped = WINANSI[ch];
    out += mapped ?? "?";
  }
  return out;
}

const WINANSI: Record<string, string> = {
  "€": "\x80",
  "‚": "\x82",
  "ƒ": "\x83",
  "„": "\x84",
  "…": "\x85",
  "†": "\x86",
  "‡": "\x87",
  "ˆ": "\x88",
  "‰": "\x89",
  "Š": "\x8A",
  "‹": "\x8B",
  "Œ": "\x8C",
  "Ž": "\x8E",
  "‘": "\x91",
  "’": "\x92",
  "“": "\x93",
  "”": "\x94",
  "•": "\x95",
  "–": "\x96",
  "—": "\x97",
  "˜": "\x98",
  "™": "\x99",
  "š": "\x9A",
  "›": "\x9B",
  "œ": "\x9C",
  "ž": "\x9E",
  "Ÿ": "\x9F",
  "\u00A0": "\xA0",
  "¡": "\xA1",
  "¢": "\xA2",
  "£": "\xA3",
  "¤": "\xA4",
  "¥": "\xA5",
  "¦": "\xA6",
  "§": "\xA7",
  "¨": "\xA8",
  "©": "\xA9",
  "ª": "\xAA",
  "«": "\xAB",
  "¬": "\xAC",
  "®": "\xAE",
  "¯": "\xAF",
  "°": "\xB0",
  "±": "\xB1",
  "²": "\xB2",
  "³": "\xB3",
  "´": "\xB4",
  "µ": "\xB5",
  "¶": "\xB6",
  "·": "\xB7",
  "¸": "\xB8",
  "¹": "\xB9",
  "º": "\xBA",
  "»": "\xBB",
  "¼": "\xBC",
  "½": "\xBD",
  "¾": "\xBE",
  "¿": "\xBF",
  "À": "\xC0",
  "Á": "\xC1",
  "Â": "\xC2",
  "Ã": "\xC3",
  "Ä": "\xC4",
  "Å": "\xC5",
  "Æ": "\xC6",
  "Ç": "\xC7",
  "È": "\xC8",
  "É": "\xC9",
  "Ê": "\xCA",
  "Ë": "\xCB",
  "Ì": "\xCC",
  "Í": "\xCD",
  "Î": "\xCE",
  "Ï": "\xCF",
  "Ð": "\xD0",
  "Ñ": "\xD1",
  "Ò": "\xD2",
  "Ó": "\xD3",
  "Ô": "\xD4",
  "Õ": "\xD5",
  "Ö": "\xD6",
  "×": "\xD7",
  "Ø": "\xD8",
  "Ù": "\xD9",
  "Ú": "\xDA",
  "Û": "\xDB",
  "Ü": "\xDC",
  "Ý": "\xDD",
  "Þ": "\xDE",
  "ß": "\xDF",
  "à": "\xE0",
  "á": "\xE1",
  "â": "\xE2",
  "ã": "\xE3",
  "ä": "\xE4",
  "å": "\xE5",
  "æ": "\xE6",
  "ç": "\xE7",
  "è": "\xE8",
  "é": "\xE9",
  "ê": "\xEA",
  "ë": "\xEB",
  "ì": "\xEC",
  "í": "\xED",
  "î": "\xEE",
  "ï": "\xEF",
  "ð": "\xF0",
  "ñ": "\xF1",
  "ò": "\xF2",
  "ó": "\xF3",
  "ô": "\xF4",
  "õ": "\xF5",
  "ö": "\xF6",
  "÷": "\xF7",
  "ø": "\xF8",
  "ù": "\xF9",
  "ú": "\xFA",
  "û": "\xFB",
  "ü": "\xFC",
  "ý": "\xFD",
  "þ": "\xFE",
  "ÿ": "\xFF",
};

/** Response that the browser saves as a file. */
export function jsonDownload(data: unknown, filename: string): Response {
  return fileDownload(JSON.stringify(data, null, 2), filename, "application/json; charset=utf-8");
}

export function fileDownload(body: string | Uint8Array, filename: string, contentType: string): Response {
  const payload: BodyInit = typeof body === "string" ? body : Buffer.from(body);
  return new Response(payload, {
    headers: {
      "Content-Type": contentType,
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}

export const exportFilename = (session: Pick<InterviewSession, "created_at" | "candidate_label">, format: ExportFormat = "json") => {
  const day = session.created_at.slice(0, 10);
  const slug = session.candidate_label
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40)
    .toLowerCase() || "candidat";
  return `entretien-${slug}-${day}.${format === "csv" ? "csv" : format}`;
};

export function parseExportFormat(value: string | null): ExportFormat {
  if (value === "pdf" || value === "csv" || value === "json") return value;
  return "json";
}
