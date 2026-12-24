import { describe, expect, it } from "vitest";
import type { InterviewReview, InterviewSession, Report, TranscriptTurn } from "@/lib/db/types";
import { silentAnalysis, type InterviewAnalysis } from "@/lib/interview/analysis";
import { buildInterviewCsv, buildInterviewExport, buildInterviewPdf } from "@/lib/interview/export";
import { emptyMemory } from "@/lib/interview/memory";
import { buildReport } from "@/lib/interview/report";
import { testLogisticsBrief } from "@/lib/job.test-fixture";

const T0 = "2026-11-17T09:00:00.000Z";
const session: InterviewSession = {
  id: "s1", agency_id: "a1", job_id: "j1", interview_config_id: "c1", token: "t", candidate_label: "Karim",
  candidate_email: null, candidate_civility: null, candidate_first_name: null, candidate_last_name: null,
  application_id: null, expires_at: null, revoked_at: null, invited_at: null, is_synthetic: false, status: "completed", mode: "audio", engine: "gemini",
  end_reason: "completed", live_starts: 1, max_attempts: 2, attempts_used: 2, memory: emptyMemory(),
  recruiter_status: "to_review", recruiter_rating: null, is_favorite: false, next_action: null,
  created_at: T0, started_at: T0, completed_at: T0,
};
const turn = (id: string, attempt_number: number, role: "agent" | "candidate", text: string): TranscriptTurn => ({
  id, session_id: "s1", agency_id: "a1", attempt_number, seq: 1, role, text, created_at: T0, started_at: null,
  duration_seconds: null, conversation_id: null,
});
const transcript = [
  turn("old", 1, "candidate", "Premier essai"),
  turn("t1", 2, "agent", "Un exemple ?"),
  turn("t2", 2, "candidate", "Trois ans en entrepôt"),
];
const evidence = [{ turn_id: "t2", quote: "Trois ans en entrepôt" }];
const analysis: InterviewAnalysis = {
  version: 2, generated_at: T0, approximate_times: true, summary: ["Il a travaillé en entrepôt."],
  key_points: [{ label: "Expérience", status: "covered", statement: "Trois ans", evidence }],
  to_check: [
    { kind: "contradiction", statement: "Deux durées différentes.", evidence },
    { kind: "unanswered", statement: "Permis non précisé.", evidence },
  ],
  criteria: [
    { key: "relevance", level: "satisfactory", justification: "Il cite trois ans.", evidence },
    { key: "precision", level: "solid", justification: "Il donne une durée.", evidence },
  ],
  hard_questions: [{ question: { turn_id: "t1", quote: "Un exemple ?" }, answer: "nuanced", statement: "Il cite un lieu.", evidence }],
};
const report = (patch: Partial<Report> = {}, endReason: "left" | "completed" = "completed"): Report => ({
  id: "r2", session_id: "s1", agency_id: "a1", attempt_number: 2, created_at: T0, analysis,
  content: buildReport({
    sessionId: "s1", candidateLabel: "Karim", isSynthetic: false, mode: "audio", endReason, durationSeconds: 30,
    job: testLogisticsBrief("2026-11-17"), memory: emptyMemory(), transcriptTurns: 2,
  }),
  ...patch,
});
const review: InterviewReview = {
  session_id: "s1", agency_id: "a1", attempt_number: 2, criteria: { relevance: "to_explore", precision: "solid" },
  notes: `Rappeler mardi\nhttps://exemple.test/${"a".repeat(150)}`, notes_version: 1, updated_by: null, updated_at: T0,
};

/** The text of the PDF, one line per printed line. */
const read = (pdf: Uint8Array) =>
  [...new TextDecoder("windows-1252").decode(pdf).matchAll(/^\((.*)\) Tj$/gm)].map((m) => m[1].replace(/\\([()\\])/g, "$1"));

const earlier = { ...report({ id: "r1", attempt_number: 1, analysis: null }, "left") };
earlier.content.duration_seconds = 61;
const all = {
  session, reports: [earlier, report()], transcript,
  reviews: [{ ...review, attempt_number: 1, criteria: {}, notes: "Note du premier" }, review],
};

describe("export of two attempts", () => {
  it("gives each one its own part in the JSON", () => {
    const { attempts } = buildInterviewExport({ ...all, audience: "recruiter" });
    expect(attempts).toMatchObject([
      { attempt_number: 1, report: { end_reason: "left" }, analysis: null, review: { notes: "Note du premier" }, transcript: [{ text: "Premier essai" }] },
      { attempt_number: 2, report: { end_reason: "completed" }, analysis, review: { criteria: review.criteria }, transcript: [{}, {}] },
    ]);
  });

  it("keeps the analysis and the notes out of the candidate's copy", () => {
    const { attempts } = buildInterviewExport({ ...all, audience: "candidate" });
    expect(attempts.map((a) => Object.keys(a))).toEqual(Array(2).fill(["attempt_number", "report", "transcript"]));
  });

  it("gives each one its own part in the PDF", () => {
    const lines = read(buildInterviewPdf(all));
    const order = [
      "Entretien 1", "Durée : 1 min 01 s", "Entretien incomplet — analyse non disponible", "Note du premier", "[Candidat] Premier essai",
      "Entretien 2", "Durée : 30 s", "Analyse", "Rappeler mardi", "[Candidat] Trois ans en entrepôt",
    ].map((line) => lines.indexOf(line));
    expect(order.every((at, i) => at > (order[i - 1] ?? 0))).toBe(true);
  });

  it("gives each one its own part in the CSV", () => {
    const csv = buildInterviewCsv(all);
    const order = [
      '"entretien";"1"', '"notes_recruteur";"Note du premier"', '"Premier essai"',
      '"entretien";"2"', '"Pertinence métier";"À creuser (modifié par un recruteur, IA : Satisfaisant)"', '"Trois ans en entrepôt"',
    ].map((part) => csv.indexOf(part));
    expect(order.every((at, i) => at > (order[i - 1] ?? 0))).toBe(true);
  });
});

describe("PDF of an interview", () => {
  const pdf = (saved: Report | null, reviews: InterviewReview[] = []) =>
    read(buildInterviewPdf({ session, reports: saved ? [saved] : [], transcript: saved ? transcript.slice(1) : [], reviews }));
  const lines = pdf(report(), [review]);
  const text = lines.join("\n");

  it("holds the analysis and the notes before the transcript", () => {
    const order = [
      "Entretien 2", "Analyse", "Résumé", "Critères du poste", "Points clés", "Contradictions à éclaircir",
      "Questions exigeantes et relances", "Points à vérifier", "Notes du recruteur", "Transcription",
    ].map((title) => lines.indexOf(title));
    expect(order.every((at, i) => at > (order[i - 1] ?? 0))).toBe(true);
    for (const said of [
      "Il a travaillé en entrepôt.", "Il cite trois ans.", "« Trois ans en entrepôt »", "Réponse nuancée : Il cite un lieu.",
      "- Débit de parole : Non mesuré", "Rappeler mardi",
    ]) expect(lines).toContain(said);
    expect(text).toContain("Analyse générée par une IA");
  });

  it("shows the recruiter's level with the one of the AI, only when they differ", () => {
    expect(lines).toContain("- Pertinence métier : À creuser (modifié par un recruteur, IA : Satisfaisant)");
    expect(lines).toContain("- Précision : Solide");
  });

  it("breaks a long link instead of leaving the page", () => {
    expect(Math.max(...lines.map((l) => l.length))).toBeLessThanOrEqual(92);
    expect(lines.join("")).toContain("a".repeat(150));
  });

  it("never says that the candidate asked nothing", () => {
    expect(text).not.toContain("Questions du candidat");
  });

  it("says which words come from the CV", () => {
    const withCv: InterviewAnalysis = {
      ...analysis, to_check: [{ kind: "contradiction", statement: "Le CV indique un an.", evidence, cv_quotes: ["2023 – 2024"] }],
    };
    const lines = pdf(report({ analysis: withCv }));
    const at = lines.indexOf("- Le CV indique un an.");
    expect(lines.slice(at + 1, at + 3)).toEqual(["Dit en entretien : « Trois ans en entrepôt »", "Écrit dans le CV : « 2023 – 2024 »"]);
    const exported = (audience: "candidate" | "recruiter") =>
      JSON.stringify(buildInterviewExport({ ...all, reports: [report({ analysis: withCv })], audience }));
    expect(exported("recruiter")).toContain('"cv_quotes":["2023 – 2024"]');
    expect(exported("candidate")).not.toMatch(/cv_quotes|2023|Le CV/);
  });

  it("reads a version 1 analysis", () => {
    const { generated_at, approximate_times, summary, key_points, to_check } = analysis;
    const saved: InterviewAnalysis = { version: 1, generated_at, approximate_times, summary, key_points, to_check };
    const v1 = pdf(report({ analysis: saved }));
    expect(v1).toContain("Points clés");
    expect(v1).not.toContain("Critères du poste");
  });

  it("leaves out an analysis of replaced turns, and says when the interview is incomplete", () => {
    const stale = { ...analysis, key_points: [{ ...analysis.key_points[0], evidence: [{ turn_id: "gone", quote: "x" }] }] };
    expect(pdf(report({ analysis: stale }))).toContain("Analyse non disponible pour le moment");
    const left = pdf(report({ analysis: null }, "left"), [review]);
    expect(left).toContain("Entretien incomplet — analyse non disponible");
    expect(left).toContain("Rappeler mardi");
  });

  it("works for a silent candidate and without a report", () => {
    expect(pdf(report({ analysis: silentAnalysis(["Expérience"]) }))).toContain("- Précision : Non abordé");
    expect(pdf(null)).toContain("Pas encore de compte rendu structuré.");
  });
});
