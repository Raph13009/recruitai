import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { startedInterview, temporaryReplay } from "@/lib/recording/test-kit";

vi.mock("server-only", () => ({}));
const gemini = vi.hoisted(() => ({ generateGeminiJson: vi.fn() }));
vi.mock("@/lib/gemini/generate", () => gemini);

let cleanup: () => void;
beforeAll(() => (cleanup = temporaryReplay()));
afterAll(() => cleanup());

it("fills an empty report without taking anything from the latest attempt", async () => {
  const db = await import("@/lib/db");
  const { updateReport } = await import("@/lib/db/replay");
  const { token, sessionId, agencyId } = await startedInterview(2);
  const said = [{ role: "agent" as const, text: "Votre expérience ?" }, { role: "candidate" as const, text: "Trois ans de paie." }];

  await db.appendTranscript(token, said);
  await db.completeSession(token, "left", "audio");
  await db.markStarted(token, "avatar", "gemini");
  await db.appendTranscript(token, said);
  await db.completeSession(token, "completed", "avatar");
  for (const [i, seconds] of [45, 600].entries()) {
    const { id, content } = (await db.listReports(sessionId))[i];
    await updateReport(id, agencyId, { content: { ...content, duration_seconds: seconds } });
  }

  vi.stubEnv("GEMINI_API_KEY", "test");
  for (const sector of ["paie", "audit"]) {
    gemini.generateGeminiJson.mockResolvedValueOnce(JSON.stringify({
      name: null, experience_sector: [{ raw: sector }], experience_tasks: [], availability: null, shift_preference: null,
      salary_expectation: null, candidate_questions: [],
    }));
  }
  expect(await db.enrichSparseSessionReports(agencyId, sessionId)).toBe(2);
  expect((await db.listReports(sessionId)).map(({ content: c }) => [c.end_reason, c.duration_seconds, c.mode, c.engine])).toEqual([
    ["left", 45, "audio", "demo"], ["completed", 600, "avatar", "gemini"],
  ]);
  const sectors = (await db.listReports(sessionId)).map(({ content: c }) => JSON.stringify(c.declared));
  expect(sectors[0]).toContain("paie");
  expect(sectors[0]).not.toContain("audit");
  expect(sectors[1]).toContain("audit");
  expect(sectors[1]).not.toContain("paie");
  expect(JSON.stringify((await db.getSession(agencyId, sessionId))!.memory)).toContain("audit");
});
