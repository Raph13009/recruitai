import { describe, expect, it } from "vitest";
import { interviewPreview } from "@/lib/ats/interview-preview";
import type { Report, TranscriptTurn } from "@/lib/db/types";
import type { InterviewAnalysis } from "@/lib/interview/analysis";
import type { InterviewReport } from "@/lib/interview/report";

const report = (patch: Partial<InterviewReport> = {}, analysis: InterviewAnalysis | null = null): Report => ({
  id: "r1",
  session_id: "s1",
  agency_id: "a1",
  attempt_number: 1,
  analysis,
  created_at: "2026-12-27T16:00:00.000Z",
  content: {
    version: 2,
    generated_at: "2026-12-27T16:00:00.000Z",
    session_id: "s1",
    candidate_label: "Camille",
    is_synthetic: false,
    mode: "avatar",
    engine: "gemini",
    end_reason: "left",
    duration_seconds: 88,
    job: {
      agency: "Agence",
      title: "Comptable",
      location: null,
      start_date: null,
      working_hours: [],
      salary_gross_hourly_eur: null,
    },
    declared: {
      name: { raw: "Victoria", normalized: null },
      experience_sector: [{ raw: "comptabilité", normalized: "comptabilité" }],
      experience_tasks: [],
      availability: { raw: "disponible", normalized: "immediate" },
      shift_preference: null,
      salary_expectation: null,
      candidate_questions: [],
    },
    points_to_review: [],
    not_collected: [],
    transcript_turns: 4,
    scoring: null,
    ranking: null,
    hiring_recommendation: null,
    notice: "",
    ...patch,
  },
});

const turn = (id: string, role: TranscriptTurn["role"], text: string): TranscriptTurn => ({
  id,
  session_id: "s1",
  agency_id: "a1",
  attempt_number: 1,
  seq: 1,
  role,
  text,
  created_at: "2026-12-27T16:00:00.000Z",
  started_at: null,
  duration_seconds: null,
  conversation_id: null,
});

const analysis = (): InterviewAnalysis => ({
  version: 2,
  generated_at: "2026-12-27T16:10:00.000Z",
  approximate_times: false,
  summary: [
    "Le candidat postule pour le poste de collaborateur comptable.",
    "Il déclare avoir tenu la comptabilité de son entreprise.",
    "Il n’a pas donné d’exemple chiffré.",
  ],
  key_points: [],
  to_check: [{ kind: "unanswered", statement: "La formation n’a pas été précisée.", evidence: [] }],
  criteria: [
    { key: "relevance", level: "to_explore", justification: null, evidence: [] },
    { key: "precision", level: "satisfactory", justification: null, evidence: [] },
  ],
});

describe("interview preview", () => {
  it("says nothing before the interview starts", () => {
    expect(interviewPreview({ status: "created", report: null, transcript: [] })).toBeNull();
  });

  it("keeps a short interrupted interview readable without inventing an analysis", () => {
    const preview = interviewPreview({
      status: "completed",
      report: report(),
      transcript: [turn("t1", "candidate", "Je dois y aller.")],
    });
    expect(preview).toEqual({
      state: "incomplete",
      text: "L’entretien a duré 1 min 28 s. Il s’est arrêté trop tôt pour une analyse.",
      facts: ["Nom donné : Victoria", "Expérience : comptabilité", "Disponibilité : immédiate"],
    });
  });

  it("shows the first summary sentences and the criterion levels", () => {
    const preview = interviewPreview({
      status: "completed",
      report: report({ end_reason: "completed", duration_seconds: 400 }, analysis()),
      transcript: [turn("t1", "candidate", "J’ai tenu la comptabilité.")],
      review: { precision: "solid" },
    });
    expect(preview).toMatchObject({
      state: "ready",
      text: "Il déclare avoir tenu la comptabilité de son entreprise. Il n’a pas donné d’exemple chiffré.",
      criteria: [
        { label: "Pertinence métier", level: "to_explore" },
        { label: "Précision", level: "solid" },
      ],
      checks: ["La formation n’a pas été précisée."],
    });
  });

  it("leaves out empty declarations", () => {
    const preview = interviewPreview({
      status: "completed",
      report: report({
        declared: {
          name: { raw: "Candidat", normalized: null },
          experience_sector: [],
          experience_tasks: [],
          availability: { raw: "null", normalized: null },
          shift_preference: null,
          salary_expectation: { raw: "non mentionné", normalized: null },
          candidate_questions: [],
        },
      }),
      transcript: [turn("t1", "candidate", "Je dois y aller.")],
    });
    expect(preview).toMatchObject({ state: "incomplete", facts: [] });
  });
});
