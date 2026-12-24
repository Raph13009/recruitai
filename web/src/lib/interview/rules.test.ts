// Behaviors merged from Raphaël's latest commits (fc894ab, 266f6d7, df0c22f).
import { describe, expect, it } from "vitest";
import type { InterviewSession, Report, TranscriptTurn } from "@/lib/db/types";
import { buildInterviewExport } from "@/lib/interview/export";
import { applyFact, emptyMemory } from "@/lib/interview/memory";
import { buildSystemInstruction } from "@/lib/interview/prompt";
import { buildReport } from "@/lib/interview/report";
import { testLogisticsBrief } from "@/lib/job.test-fixture";

const job = testLogisticsBrief("2026-11-17");
const T0 = "2026-11-17T09:00:00.000Z";

describe("interviewer rules", () => {
  const prompt = buildSystemInstruction(job, "Camille", "Aoede");

  it("rejects inappropriate or absurd answers and never records them", () => {
    expect(prompt).toMatch(/Insultes\s*\/\s*illégal\s*\/\s*absurde/i);
    expect(prompt).toContain("N'enregistre jamais d'insultes, d'absurde ou d'illégal.");
    expect(prompt).toContain("ne l'enregistre pas");
  });

  it("follows up on vague answers and reframes off-topic ones from the job sheet", () => {
    expect(prompt).toContain("Écoute entière");
    expect(prompt).toContain("Relances contextualisées");
    expect(prompt).toContain(job.tasks!.toLowerCase());
  });

  it("tells the interviewer to always finish her sentence (never stop mid-phrase)", () => {
    expect(prompt).toContain("Termine toujours ta phrase");
    expect(prompt).toContain("Ne te coupe pas");
  });
});


describe("shift preference", () => {
  it("keeps French values when the model answers in English", () => {
    const both = applyFact(emptyMemory(), { field: "shift_preference", raw: "les deux", normalized: "both" }, job.working_hours);
    expect(both.shift_preference?.normalized).toBe("les deux");
    const none = applyFact(emptyMemory(), { field: "shift_preference", raw: "aucun", normalized: "None" }, job.working_hours);
    expect(none.shift_preference?.normalized).toBe("aucun");
  });
});

describe("JSON export", () => {
  const session: InterviewSession = {
    id: "s1", agency_id: "a1", job_id: "j1", interview_config_id: "c1", token: "secret-link",
    candidate_label: "Karim – à rappeler lundi", candidate_email: null, invited_at: null, is_synthetic: false,
    candidate_civility: null, candidate_first_name: null, candidate_last_name: null,
    application_id: null, expires_at: null, revoked_at: null,
    status: "completed", mode: "audio",
    engine: "gemini", end_reason: "completed", live_starts: 1, max_attempts: 1, attempts_used: 1, memory: emptyMemory(),
    recruiter_status: "to_review", recruiter_rating: null, is_favorite: false, next_action: null,
    created_at: T0, started_at: T0, completed_at: T0,
  };
  const report: Report = {
    id: "r1", session_id: "s1", agency_id: "a1", attempt_number: 1, created_at: T0, analysis: null,
    content: buildReport({
      sessionId: "s1", candidateLabel: session.candidate_label, isSynthetic: false, mode: "audio", engine: "gemini",
      endReason: "completed", durationSeconds: 300, job, memory: emptyMemory(), transcriptTurns: 1, now: new Date(T0),
    }),
  };
  const transcript: TranscriptTurn[] = [
    {
      id: "t1", session_id: "s1", agency_id: "a1", attempt_number: 1, seq: 1, role: "agent", text: "Bonjour",
      created_at: T0, started_at: null, duration_seconds: null, conversation_id: null,
    },
  ];

  it("gives the candidate their conversation without the agency's internal label", () => {
    const data = buildInterviewExport({ session, reports: [report], transcript, audience: "candidate" });
    const text = JSON.stringify(data);
    expect(text).not.toContain("à rappeler");
    expect(text).not.toContain("secret-link");
    expect(data.attempts[0].transcript).toEqual([{ seq: 1, role: "agent", text: "Bonjour", created_at: T0 }]);
    expect(data.attempts[0].report).not.toHaveProperty("candidate_label");
  });

  it("gives the agency everything, with no score", () => {
    const data = buildInterviewExport({ session, reports: [report], transcript, audience: "recruiter" });
    expect(data.session).toMatchObject({ id: "s1", candidate_label: session.candidate_label });
    expect(data.attempts[0].report).toMatchObject({ candidate_label: session.candidate_label, scoring: null });
  });
});
