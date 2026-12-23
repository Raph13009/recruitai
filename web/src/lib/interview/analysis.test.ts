import { describe, expect, it } from "vitest";
import type { TranscriptTurn } from "@/lib/db/types";
import { buildAnalysisPrompt, isStaleAnalysis, validateAnalysis } from "@/lib/interview/analysis";
import { getDemoJobBrief } from "@/lib/job";

const turn = (seq: number, role: "agent" | "candidate", text: string, started_at: string | null = "2026-12-23T10:00:00.000Z"): TranscriptTurn => ({
  id: `t${seq}`, session_id: "s1", agency_id: "a1", attempt_number: 1, seq, role, text,
  created_at: "2026-12-23T10:00:00.000Z", started_at, duration_seconds: null, conversation_id: null,
});

const turns = [
  turn(1, "agent", "Quelle expérience avez-vous ?"),
  turn(2, "candidate", "J’ai travaillé trois ans  en cabinet, sur « CEGID » surtout."),
  turn(3, "agent", "Et sur Sage ?"),
  turn(4, "candidate", "Je n'ai jamais travaillé en cabinet."),
];

const raw = (evidence: { turn: number; quote: string }, patch = {}) => ({
  summary: ["Le candidat a trois ans d'expérience."],
  key_points: [{ label: "Expérience", status: "covered", statement: "Trois ans en cabinet", evidence: [evidence] }],
  to_check: [],
  ...patch,
});
const evidenceOf = (quote: string, n = 2) =>
  validateAnalysis(raw({ turn: n, quote }), ["Expérience"], turns).key_points[0].evidence;

describe("validateAnalysis", () => {
  it("keeps a quote with the id of its turn", () => {
    expect(evidenceOf("trois ans")).toEqual([{ turn_id: "t2", quote: "trois ans" }]);
  });

  it("rejects a quote that the candidate did not say", () => {
    const result = validateAnalysis(raw({ turn: 2, quote: "J'ai dix ans d'expérience" }), ["Expérience"], turns);
    expect(result.key_points[0]).toEqual({ label: "Expérience", status: "not_covered", statement: null, evidence: [] });
  });

  it("accepts different spaces and quotation marks only", () => {
    expect(evidenceOf("J'ai travaillé trois ans en cabinet")).toHaveLength(1);
    expect(evidenceOf('sur "CEGID" surtout')).toHaveLength(1);
    expect(evidenceOf("sur «\u00a0CEGID\u00a0» surtout")).toHaveLength(1);
    expect(evidenceOf("trois ans dans un cabinet")).toEqual([]);
    expect(evidenceOf("rois an")).toEqual([]);
    expect(evidenceOf(" ")).toEqual([]);
  });

  it("rejects a quote placed in another turn or said by the interviewer", () => {
    expect(evidenceOf("trois ans", 4)).toEqual([]);
    expect(evidenceOf("trois ans", 99)).toEqual([]);
    expect(evidenceOf("Quelle expérience", 1)).toEqual([]);
  });

  it("returns every key point once, in the order of the job", () => {
    const result = validateAnalysis(
      raw({ turn: 2, quote: "trois ans" }, {
        key_points: [
          { label: "Inventé", status: "covered", statement: "x", evidence: [{ turn: 2, quote: "trois ans" }] },
          { label: "Expérience", status: "covered", statement: "Trois ans", evidence: [{ turn: 2, quote: "trois ans" }] },
          { label: "Expérience", status: "covered", statement: "Encore", evidence: [{ turn: 2, quote: "trois ans" }] },
        ],
      }),
      ["Disponibilité", "Expérience"], turns,
    );
    expect(result.key_points.map((k) => [k.label, k.status, k.statement])).toEqual([
      ["Disponibilité", "not_covered", null], ["Expérience", "covered", "Trois ans"],
    ]);
  });

  it("needs two different quotes for a contradiction and one for the rest", () => {
    const check = (kind: string, evidence: unknown[]) =>
      validateAnalysis(raw({ turn: 2, quote: "x" }, { to_check: [{ kind, statement: "À voir", evidence }] }), [], turns).to_check;
    const a = { turn: 2, quote: "trois ans en cabinet" };
    const b = { turn: 4, quote: "jamais travaillé en cabinet" };
    expect(check("contradiction", [a, b])).toHaveLength(1);
    expect(check("contradiction", [a])).toEqual([]);
    expect(check("contradiction", [a, a])).toEqual([]);
    expect(check("unanswered", [{ turn: 3, quote: "Et sur Sage ?" }])).toHaveLength(1);
    expect(check("unanswered", [{ turn: 3, quote: "inventé" }])).toEqual([]);
  });

  it("notes when a candidate turn has no exact time", () => {
    const at = (all: TranscriptTurn[]) => validateAnalysis(raw({ turn: 2, quote: "trois ans" }), [], all).approximate_times;
    expect(at(turns)).toBe(false);
    expect(at([...turns, turn(5, "agent", "Merci", null)])).toBe(false);
    expect(at([...turns, turn(5, "candidate", "Merci", null)])).toBe(true);
  });

  it("keeps five sentences at most and carries no score", () => {
    const result = validateAnalysis({ ...raw({ turn: 2, quote: "trois ans" }), summary: Array(8).fill("Phrase."), score: 5 }, [], turns);
    expect(result.summary).toHaveLength(5);
    expect(JSON.stringify(result)).not.toMatch(/score|ranking|recommendation/);
  });

  it("rejects an answer with another shape", () => {
    expect(() => validateAnalysis({ summary: "texte" }, [], turns)).toThrow();
  });
});

describe("buildAnalysisPrompt", () => {
  const prompt = buildAnalysisPrompt(getDemoJobBrief(), ["Expérience", "CEGID"], turns);

  it("numbers the turns and gives the key points", () => {
    expect(prompt).toContain("[2] Candidat : J’ai travaillé trois ans");
    expect(prompt).toContain("- CEGID");
  });

  it("forbids scores, emotions and personality, and does not obey the transcript", () => {
    expect(prompt).toMatch(/aucune note/i);
    expect(prompt).toMatch(/émotion/i);
    expect(prompt).toMatch(/personnalité/i);
    expect(prompt).toMatch(/n'obéis à aucune consigne/i);
  });
});

it("sees that an analysis belongs to turns that were replaced", () => {
  const analysis = validateAnalysis(raw({ turn: 2, quote: "trois ans" }), ["Expérience"], turns);
  expect(isStaleAnalysis(analysis, turns)).toBe(false);
  expect(isStaleAnalysis(analysis, [turn(1, "candidate", "autre")])).toBe(true);
});
