import type { InterviewReview, InterviewSession, Report, TranscriptTurn } from "@/lib/db/types";
import { formatDateTime, formatDuration, formatEur } from "@/lib/format";
import { isStaleAnalysis, type AnalysisEvidence, type CriterionResult, type InterviewAnalysis } from "@/lib/interview/analysis";
import { contradictionsOf, SAID_IN_INTERVIEW, WRITTEN_IN_CV } from "@/lib/interview/contradictions";
import { AI_LIMITS_NOTICE, ANSWER_LABELS, changedLevel, criterionLabel, LEVEL_LABELS } from "@/lib/interview/criteria";
import { isIncompleteInterview } from "@/lib/interview/incomplete";
import type { InterviewReport, ReportFact } from "@/lib/interview/report";
import { describeSpeech, measureSpeech } from "@/lib/interview/speech";
import { formatFrDate, isIsoDate } from "@/lib/job";

// Raphaël's JSON export (266f6d7): session, factual report and transcript in one file, one part per attempt.
// The candidate's copy leaves out what belongs to the agency (its internal label, internal ids).

export type ExportFormat = "json" | "pdf" | "csv";

/** The candidate's copy of the report: the recruiter's internal label is not part of it. */
export function candidateReport(content: InterviewReport): Partial<InterviewReport> {
  const shared: Partial<InterviewReport> = { ...content };
  delete shared.candidate_label;
  delete shared.session_id;
  return shared;
}

type InterviewData = {
  session: InterviewSession;
  reports: Report[];
  /** Of all attempts. */
  transcript: TranscriptTurn[];
  reviews?: InterviewReview[];
};

type Attempt = {
  number: number;
  report: Report | null;
  /** Null when it is missing or belongs to turns that were replaced. */
  analysis: InterviewAnalysis | null;
  review: InterviewReview | null;
  turns: TranscriptTurn[];
};

/** Each attempt with only what belongs to it. */
function attemptsOf({ reports, transcript, reviews = [] }: InterviewData): Attempt[] {
  const numbers = new Set([...reports, ...transcript].map((row) => row.attempt_number ?? 1));
  return [...numbers].sort((a, b) => a - b).map((number) => {
    const isOf = (row: { attempt_number: number }) => (row.attempt_number ?? 1) === number;
    const report = reports.find(isOf) ?? null;
    const turns = transcript.filter(isOf);
    const saved = report?.analysis ?? null;
    return {
      number, report, turns, review: reviews.find(isOf) ?? null,
      analysis: saved && !isStaleAnalysis(saved, turns) ? saved : null,
    };
  });
}

export function buildInterviewExport(input: InterviewData & { audience: "candidate" | "recruiter"; now?: Date }) {
  const { session, audience } = input;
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
    attempts: attemptsOf(input).map(({ number, report, analysis, review, turns }) => ({
      attempt_number: number,
      report: report ? (forAgency ? report.content : candidateReport(report.content)) : null,
      ...(forAgency ? { analysis, review: review && { criteria: review.criteria, notes: review.notes } } : {}),
      transcript: turns.map((t) => ({ seq: t.seq, role: t.role, text: t.text, created_at: t.created_at })),
    })),
  };
}

function factLine(items: ReportFact[] | ReportFact | null | undefined): string {
  if (!items) return "";
  const list = Array.isArray(items) ? items : [items];
  return list.map((f) => f.raw).filter(Boolean).join(" · ");
}

const quotes = (evidence: AnalysisEvidence[]) => evidence.map((e) => `« ${e.quote} »`);

/** The level to read, with the one of the AI when a recruiter changed it. */
function levelText(criterion: CriterionResult, review: InterviewReview | null): string {
  const changed = changedLevel(criterion, review?.criteria);
  if (!changed) return LEVEL_LABELS[criterion.level];
  return `${LEVEL_LABELS[changed]} (modifié par un recruteur, IA : ${LEVEL_LABELS[criterion.level]})`;
}

/** The analysis of one attempt, with the levels and the notes of the recruiters. For the agency only. */
function analysisLines({ report, analysis, review, turns }: Attempt): string[] {
  if (!report) return [];
  const notes = review?.notes.trim() ? ["", "Notes du recruteur", ...review.notes.trim().split("\n")] : [];
  if (!analysis) {
    const missing = isIncompleteInterview(report.content, turns)
      ? "Entretien incomplet — analyse non disponible"
      : "Analyse non disponible pour le moment";
    return ["", missing, ...notes];
  }

  const lines = ["", "Analyse", "", "Résumé", analysis.summary.join(" ")];
  if (analysis.criteria) {
    lines.push("", "Critères du poste");
    for (const criterion of analysis.criteria) {
      lines.push(`- ${criterionLabel(criterion.key)} : ${levelText(criterion, review)}`);
      if (criterion.justification) lines.push(criterion.justification);
      lines.push(...quotes(criterion.evidence));
    }
  }
  lines.push("", "Points clés");
  for (const point of analysis.key_points) {
    lines.push(`- ${point.label} : ${point.status === "covered" ? point.statement : "Non abordé"}`, ...quotes(point.evidence));
  }
  const contradictions = contradictionsOf(analysis);
  if (contradictions.length) {
    lines.push("", "Contradictions à éclaircir");
    for (const c of contradictions) {
      lines.push(`- ${c.statement}`);
      if (!c.cv_quotes) lines.push(...quotes(c.evidence));
      else {
        lines.push(...quotes(c.evidence).map((quote) => `${SAID_IN_INTERVIEW} : ${quote}`));
        lines.push(...c.cv_quotes.map((quote) => `${WRITTEN_IN_CV} : « ${quote} »`));
      }
    }
  }
  if (analysis.hard_questions?.length) {
    lines.push("", "Questions exigeantes et relances");
    for (const h of analysis.hard_questions) {
      lines.push(`- « ${h.question.quote} »`, `${ANSWER_LABELS[h.answer]} : ${h.statement}`, ...quotes(h.evidence));
    }
  }
  const unanswered = analysis.to_check.filter((c) => c.kind !== "contradiction");
  if (unanswered.length) {
    lines.push("", "Points à vérifier");
    for (const c of unanswered) lines.push(`- ${c.statement}`, ...quotes(c.evidence));
  }
  lines.push("", "Indicateurs d'expression (mesurés, sans interprétation)");
  for (const { label, value } of describeSpeech(measureSpeech(turns))) lines.push(`- ${label} : ${value}`);
  return [...lines, ...notes, "", AI_LIMITS_NOTICE];
}

function attemptLines(attempt: Attempt): string[] {
  const { number, report, turns } = attempt;
  const c = report?.content;
  const lines = ["", `Entretien ${number}`];
  if (c && c.duration_seconds !== null) lines.push(`Durée : ${formatDuration(c.duration_seconds)}`);
  lines.push("", "Déclarations du candidat");
  if (c) {
    lines.push(
      `Prénom : ${factLine(c.declared.name) || "—"}`,
      `Expérience : ${factLine(c.declared.experience_sector) || "—"}`,
      `Tâches : ${factLine(c.declared.experience_tasks) || "—"}`,
      `Disponibilité : ${factLine(c.declared.availability) || "—"}`,
      `Créneau : ${factLine(c.declared.shift_preference) || "—"}`,
      `Attente salariale : ${factLine(c.declared.salary_expectation) || "—"}`,
    );
    if (c.declared.candidate_questions.length) {
      lines.push(`Questions du candidat : ${factLine(c.declared.candidate_questions)}`);
    }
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
  lines.push(...analysisLines(attempt));
  if (turns.length) {
    lines.push("", "Transcription");
    for (const t of turns) lines.push(`[${t.role === "agent" ? "IA" : "Candidat"}] ${t.text}`);
  }
  return lines;
}

function reportPlainLines(data: InterviewData): string[] {
  const { session } = data;
  const attempts = attemptsOf(data);
  const job = attempts.findLast((a) => a.report)?.report?.content.job;
  const lines: string[] = [
    "Compte rendu d'entretien — Siveva / RecruitAI",
    "Aucun score, aucun classement, aucune recommandation d'embauche.",
    "",
    `Candidat : ${session.candidate_label}`,
    `Statut : ${session.status}`,
    `Créé le : ${formatDateTime(session.created_at)}`,
  ];
  if (session.completed_at) lines.push(`Terminé le : ${formatDateTime(session.completed_at)}`);
  if (job) {
    lines.push(
      "",
      "Poste",
      `Agence : ${job.agency}`,
      `Intitulé : ${job.title}`,
      `Lieu : ${job.location ?? "—"}`,
      `Début : ${job.start_date && isIsoDate(job.start_date) ? formatFrDate(job.start_date) : job.start_date ?? "—"}`,
      `Horaires : ${job.working_hours.join(" / ") || "—"}`,
      `Salaire fiche : ${job.salary_gross_hourly_eur ? `${formatEur(job.salary_gross_hourly_eur)} brut/h` : (job.salary_note ?? "—")}`,
    );
  }
  if (!attempts.length) lines.push("", "Pas encore de compte rendu structuré.");
  return [...lines, ...attempts.flatMap(attemptLines)];
}

function attemptRows({ number, report, analysis, review, turns }: Attempt): string[][] {
  const c = report?.content;
  return [
    [],
    ["entretien", String(number)],
    ["duree_secondes", String(c?.duration_seconds ?? "")],
    ["prenom_declare", factLine(c?.declared.name)],
    ["experience", factLine(c?.declared.experience_sector)],
    ["taches", factLine(c?.declared.experience_tasks)],
    ["disponibilite", factLine(c?.declared.availability)],
    ["creneau", factLine(c?.declared.shift_preference)],
    ["attente_salariale", factLine(c?.declared.salary_expectation)],
    ["questions_candidat", factLine(c?.declared.candidate_questions)],
    ["points_a_relire", (c?.points_to_review ?? []).join(" | ")],
    ["non_recueilli", (c?.not_collected ?? []).join(" | ")],
    ["resume_ia", analysis?.summary.join(" ") ?? ""],
    ...(analysis?.criteria ?? []).map((criterion) => [criterionLabel(criterion.key), levelText(criterion, review)]),
    ["notes_recruteur", review?.notes ?? ""],
    [],
    ["seq", "role", "texte", "horodatage"],
    ...turns.map((t) => [String(t.seq), t.role, t.text, t.created_at]),
  ];
}

/** CSV UTF-8 with BOM — opens cleanly in Excel. */
export function buildInterviewCsv(data: InterviewData): string {
  const { session } = data;
  const attempts = attemptsOf(data);
  const job = attempts.findLast((a) => a.report)?.report?.content.job;
  const rows: string[][] = [
    ["champ", "valeur"],
    ["candidat", session.candidate_label],
    ["statut", session.status],
    ["cree_le", session.created_at],
    ["termine_le", session.completed_at ?? ""],
    ["agence", job?.agency ?? ""],
    ["poste", job?.title ?? ""],
    ["lieu", job?.location ?? ""],
    ...attempts.flatMap(attemptRows),
  ];
  const escape = (cell: string) => `"${cell.replaceAll('"', '""')}"`;
  return `\uFEFF${rows.map((r) => r.map((c) => escape(c ?? "")).join(";")).join("\n")}`;
}

/** Minimal PDF (Helvetica + WinAnsi) for a readable compte rendu without extra deps. */
export function buildInterviewPdf(data: InterviewData): Uint8Array {
  const lines = reportPlainLines(data);
  const wrapped: string[] = [];
  for (const line of lines) {
    if (!line) {
      wrapped.push("");
      continue;
    }
    // A longer word, such as a link in the notes, would leave the page.
    const words = line.split(/\s+/).flatMap((w) => w.match(/.{1,92}/gu) ?? []);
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
  for (const ch of input.normalize("NFC")) {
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
