import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { startedInterview, temporaryReplay } from "@/lib/recording/test-kit";

vi.mock("server-only", () => ({}));
const gemini = vi.hoisted(() => ({ generateGeminiJson: vi.fn() }));
vi.mock("@/lib/gemini/generate", () => gemini);
const signedIn = vi.hoisted(() => ({ agencyId: "" }));
vi.mock("@/lib/auth/dal", () => ({
  getCurrentRecruiter: async () => ({ id: "r", role: "member", agency: { id: signedIn.agencyId, name: "x" } }),
}));

const cleanup = temporaryReplay();
afterAll(cleanup);

let db: typeof import("@/lib/db");
let replay: typeof import("@/lib/db/replay");
let service: typeof import("@/lib/interview/analysis-service");
let interview: Awaited<ReturnType<typeof startedInterview>>;

beforeAll(async () => {
  db = await import("@/lib/db");
  replay = await import("@/lib/db/replay");
  service = await import("@/lib/interview/analysis-service");
});
beforeEach(async () => {
  vi.stubEnv("GEMINI_API_KEY", "");
  interview = await startedInterview();
  gemini.generateGeminiJson.mockReset();
});

/** Answers the fact extraction and the analysis, whichever comes. */
const answer = (facts: object | null = null) =>
  gemini.generateGeminiJson.mockImplementation(async ({ schema }: { schema: { properties: object } }) =>
    JSON.stringify(
      "summary" in schema.properties
        ? { summary: ["Résumé."], key_points: [], to_check: [], criteria: [], hard_questions: [] }
        : facts ?? { name: null, experience_sector: [], experience_tasks: [], candidate_questions: [] },
    ));

const say = (...texts: string[]) =>
  db.appendTranscript(interview.token, texts.map((text) => ({ role: "candidate" as const, text })));
const finish = (reason: "completed" | "left" = "completed") => db.completeSession(interview.token, reason, "audio");
const report = async () => (await db.getReport(interview.sessionId, 1))!;
const analyze = async () => {
  const analysis = await service.analyzeAttempt(interview.agencyId, interview.sessionId, 1);
  if (analysis === "incomplete") throw new Error("incomplete");
  return analysis;
};
const analyzeWhenReady = () => service.analyzeWhenReady(interview.agencyId, interview.sessionId, 1);
const link = async () => {
  const conversation_id = randomUUID();
  await replay.linkConversation({
    conversation_id, session_id: interview.sessionId, agency_id: interview.agencyId, attempt_number: 1,
    created_at: new Date().toISOString(),
  });
  return conversation_id;
};
const timedTurns = async (text: string) =>
  replay.replaceAttemptTurns(interview.sessionId, interview.agencyId, 1, [{
    id: randomUUID(), session_id: interview.sessionId, agency_id: interview.agencyId, attempt_number: 1, seq: 1,
    role: "candidate", text, created_at: "2026-12-23T10:00:00.000Z", started_at: "2026-12-23T10:00:00.000Z",
    duration_seconds: 2, conversation_id: "c",
  }]);

describe("analyzeAttempt", () => {
  it("saves the analysis next to the report", async () => {
    answer();
    await say("Je suis disponible lundi.");
    await finish();
    expect((await analyze())?.summary).toEqual(["Résumé."]);
    expect((await report()).analysis?.approximate_times).toBe(true);
  });

  it("does not call the model when the candidate said nothing", async () => {
    await db.appendTranscript(interview.token, [{ role: "agent", text: "Bonjour ?" }]);
    await finish();
    const analysis = await analyze();
    expect(gemini.generateGeminiJson).not.toHaveBeenCalled();
    expect(analysis?.summary).toEqual(["Le candidat n'a donné aucune réponse exploitable."]);
    expect(analysis?.key_points.length).toBeGreaterThan(0);
    expect(analysis?.key_points.every((k) => k.status === "not_covered")).toBe(true);
  });

  it("never sends the candidate's label or email", async () => {
    answer();
    const session = await db.createSession(interview.agencyId, {
      jobId: interview.job.id, candidateLabel: "Étiquette interne", candidateEmail: "candidat@example.test",
    });
    await db.markStarted(session!.token, "audio", "demo");
    await db.appendTranscript(session!.token, [{ role: "candidate", text: "Bonjour" }]);
    await db.completeSession(session!.token, "completed");
    await service.analyzeAttempt(interview.agencyId, session!.id, 1);
    const sent = JSON.stringify(gemini.generateGeminiJson.mock.calls);
    expect(sent).not.toContain("Étiquette interne");
    expect(sent).not.toContain("candidat@example.test");
  });

  it("rebuilds the factual report from the exact transcript", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test");
    answer({
      name: { raw: "Je m'appelle Nora", normalized: "Nora" },
      experience_sector: [], experience_tasks: [], candidate_questions: [],
    });
    await finish();
    await db.updateSessionReview(interview.agencyId, interview.sessionId, {
      recruiter_rating: 4, recruiter_status: "not_selected", is_favorite: true,
    });
    const before = (await report()).content;
    await timedTurns("Je m'appelle Nora");
    await analyze();
    const after = await report();
    expect(after.content.declared.name?.normalized).toBe("Nora");
    expect(after.content).toMatchObject({
      end_reason: "completed", mode: "audio", engine: "demo", transcript_turns: 1,
      duration_seconds: before.duration_seconds, job: before.job, scoring: null,
    });
    expect(after.analysis?.approximate_times).toBe(false);
    expect(await db.getSession(interview.agencyId, interview.sessionId)).toMatchObject({
      recruiter_rating: 4, recruiter_status: "not_selected", is_favorite: true,
    });
  });

  it("keeps the job sheet of the day of the interview", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test");
    answer({
      name: { raw: "Je m'appelle Nora", normalized: "Nora" },
      experience_sector: [], experience_tasks: [], candidate_questions: [],
    });
    await finish();
    const before = (await report()).content;
    await timedTurns("Je m'appelle Nora");
    const { id, facts } = interview.job;
    await db.upsertJob(interview.agencyId, {
      id, status: "open", facts: { ...facts, salary_gross_hourly_eur: 99, location: "Ailleurs", working_hours: ["nuit"] },
    });
    await analyze();
    const after = (await report()).content;
    expect(after.declared.name?.normalized).toBe("Nora");
    expect(after.job).toEqual(before.job);
    expect(JSON.stringify(gemini.generateGeminiJson.mock.calls)).not.toContain("Ailleurs");
  });

  it("keeps the report when no fact is found", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test");
    answer();
    await db.recordFact(interview.token, { field: "name", raw: "Je m'appelle Léa", normalized: "Léa" });
    await finish();
    const before = (await report()).content;
    await timedTurns("Bonjour");
    await analyze();
    expect((await report()).content).toEqual({ ...before, transcript_turns: 1 });
  });

  it("keeps the rebuilt report when the analysis fails", async () => {
    await say("Bonjour");
    await finish();
    gemini.generateGeminiJson.mockRejectedValue(new Error("saturé"));
    await expect(analyze()).rejects.toThrow("saturé");
    expect((await report()).analysis).toBeNull();
  });
});

describe("an interview that the candidate left", () => {
  const reportLasting = async (seconds: number) => {
    const { id, content } = await report();
    await replay.updateReport(id, interview.agencyId, { content: { ...content, duration_seconds: seconds } });
  };
  const talk = (answers: number) =>
    db.appendTranscript(interview.token, Array.from({ length: answers }, (_, i) => [
      { role: "agent" as const, text: `Question ${i} ?` }, { role: "candidate" as const, text: `Réponse ${i}` },
    ]).flat());

  it.each([["too short", 5, 60], ["with too few answers", 2, 600]])("is not analyzed when it is %s", async (_, answers, seconds) => {
    vi.stubEnv("GEMINI_API_KEY", "test");
    answer();
    await talk(answers);
    await finish("left");
    await reportLasting(seconds);
    gemini.generateGeminiJson.mockClear();
    expect(await service.analyzeAttempt(interview.agencyId, interview.sessionId, 1)).toBe("incomplete");
    expect(gemini.generateGeminiJson).not.toHaveBeenCalled();
    expect((await report()).analysis).toBeNull();
  });

  it("is analyzed when enough was said", async () => {
    answer();
    await talk(3);
    await finish("left");
    await reportLasting(120);
    expect((await analyze())?.summary).toEqual(["Résumé."]);
  });
});

describe("analyzeWhenReady", () => {
  it("waits for the exact transcript", async () => {
    answer();
    await say("Bonjour");
    await finish();
    const conversation = await link();
    await analyzeWhenReady();
    expect((await report()).analysis).toBeNull();
    await replay.markTranscriptReceived(conversation);
    await analyzeWhenReady();
    expect((await report()).analysis).not.toBeNull();
  });

  it("runs at once for an audio interview", async () => {
    answer();
    await say("Bonjour");
    await analyzeWhenReady();
    expect(gemini.generateGeminiJson).not.toHaveBeenCalled();
    await finish();
    await analyzeWhenReady();
    expect((await report()).analysis).not.toBeNull();
  });
});

describe("analysis route", () => {
  const post = async (agencyId: string) => {
    signedIn.agencyId = agencyId;
    const { POST } = await import("@/app/api/recruiter/sessions/[id]/analysis/route");
    return POST(new Request("http://localhost/x", { method: "POST", body: JSON.stringify({ attempt: 1 }) }), {
      params: Promise.resolve({ id: interview.sessionId }),
    });
  };

  it("works for the agency only", async () => {
    answer();
    await say("Bonjour");
    await finish();
    expect((await post(randomUUID())).status).toBe(404);
    expect(gemini.generateGeminiJson).not.toHaveBeenCalled();
    expect((await post(interview.agencyId)).status).toBe(200);
    expect((await report()).analysis).not.toBeNull();
  });
});

it("stays out of the candidate's export", async () => {
  const { buildInterviewExport, candidateReport } = await import("@/lib/interview/export");
  answer();
  await say("Bonjour");
  await finish();
  await analyze();
  const session = (await db.getSession(interview.agencyId, interview.sessionId))!;
  const transcript = await db.getTranscript(interview.sessionId);
  expect(candidateReport((await report()).content)).not.toHaveProperty("analysis");
  const review = {
    session_id: session.id, agency_id: session.agency_id, attempt_number: 1, criteria: { precision: "solid" as const },
    notes: "Note privée", notes_version: 1, updated_by: null, updated_at: session.created_at,
  };
  const exported = async (audience: "candidate" | "recruiter") =>
    JSON.stringify(buildInterviewExport({ session, reports: [await report()], transcript, reviews: [review], audience }));
  expect(await exported("candidate")).not.toMatch(/Résumé\.|Note privée|criteria|"review"|"analysis"/);
  expect(await exported("recruiter")).toMatch(/Résumé\..*Note privée/);
});
