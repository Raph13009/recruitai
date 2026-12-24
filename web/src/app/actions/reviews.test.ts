import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { startedInterview, temporaryReplay } from "@/lib/recording/test-kit";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ refresh: vi.fn() }));
const signedIn = vi.hoisted(() => ({ id: "r1", agencyId: "" }));
vi.mock("@/lib/auth/dal", () => ({
  requireRecruiter: async () => ({ id: signedIn.id, role: "member", agency: { id: signedIn.agencyId, name: "x" } }),
}));

const cleanup = temporaryReplay();
afterAll(cleanup);

let actions: typeof import("@/app/actions/reviews");
let replay: typeof import("@/lib/db/replay");
let db: typeof import("@/lib/db");
let interview: Awaited<ReturnType<typeof startedInterview>>;

beforeAll(async () => {
  actions = await import("@/app/actions/reviews");
  replay = await import("@/lib/db/replay");
  db = await import("@/lib/db");
});
beforeEach(async () => {
  interview = await startedInterview(2);
  await db.completeSession(interview.token, "completed", "audio");
  signedIn.agencyId = interview.agencyId;
});

const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries({ session: interview.sessionId, attempt: "1", ...fields })) data.set(name, value);
  return data;
};
const setLevel = (criterion: string, level: string, more = {}) => actions.setCriterionLevel({}, form({ criterion, level, ...more }));
const saveNotes = (notes: string, more = {}) => actions.saveNotes({}, form({ notes, version: "0", ...more }));
const reviews = () => replay.listReviews(interview.sessionId);

describe("the review of an attempt", () => {
  it("keeps the levels and the notes apart", async () => {
    expect(await setLevel("precision", "solid")).toEqual({ ok: true });
    expect(await saveNotes("À rappeler\r\nmardi")).toMatchObject({ ok: true });
    expect(await setLevel("examples", "to_explore")).toEqual({ ok: true });
    expect(await reviews()).toMatchObject([{
      attempt_number: 1, agency_id: interview.agencyId, updated_by: "r1",
      criteria: { precision: "solid", examples: "to_explore" }, notes: "À rappeler\nmardi",
    }]);
  });

  it("refuses to replace notes that the recruiter has not seen", async () => {
    expect(await saveNotes("Première")).toEqual({ ok: true, values: { notes: "Première", version: "1" } });
    signedIn.id = "r2";
    expect(await saveNotes("Seconde")).toEqual({ error: expect.stringContaining("modifiées entre-temps") });
    expect(await reviews()).toMatchObject([{ notes: "Première", updated_by: "r1" }]);
    // A level is not a change of the notes.
    await setLevel("precision", "solid");
    expect(await saveNotes("Seconde", { version: "1" })).toMatchObject({ ok: true, values: { version: "2" } });
    expect(await reviews()).toMatchObject([{ notes: "Seconde", criteria: { precision: "solid" }, updated_by: "r2" }]);
    signedIn.id = "r1";
  });

  it("keeps two levels saved at the same time", async () => {
    await Promise.all([setLevel("precision", "solid"), setLevel("examples", "to_explore")]);
    expect((await reviews())[0].criteria).toEqual({ precision: "solid", examples: "to_explore" });
  });

  it("goes back to the level of the AI", async () => {
    await setLevel("precision", "solid");
    await setLevel("examples", "solid");
    await setLevel("precision", "");
    expect((await reviews())[0].criteria).toEqual({ examples: "solid" });
  });

  it("does not change the analysis", async () => {
    const before = await db.getReport(interview.sessionId, 1);
    await setLevel("precision", "solid");
    await saveNotes("x");
    expect(await db.getReport(interview.sessionId, 1)).toEqual(before);
  });

  it("refuses another agency", async () => {
    await saveNotes("privé");
    signedIn.agencyId = randomUUID();
    expect(await setLevel("precision", "solid")).toHaveProperty("error");
    expect(await saveNotes("effacé")).toHaveProperty("error");
    expect(await reviews()).toMatchObject([{ notes: "privé", criteria: {} }]);
  });

  it("refuses unknown values and an attempt that did not take place", async () => {
    for (const result of [
      await setLevel("precision", "not_covered"), await setLevel("charisma", "solid"),
      await setLevel("precision", "solid", { attempt: "2" }), await saveNotes("x", { attempt: "9" }),
      await saveNotes("x".repeat(5001)), await saveNotes("x", { version: "" }), await saveNotes("x", { version: "-1" }),
    ]) expect(result).toHaveProperty("error");
    expect(await reviews()).toEqual([]);
    expect(await saveNotes("x".repeat(5000))).toHaveProperty("ok", true);
  });

  it("disappears with the interview", async () => {
    await saveNotes("privé");
    await db.deleteSession(interview.agencyId, interview.sessionId);
    expect(await reviews()).toEqual([]);
  });

  it("says when it could not be saved", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { mockReplay } = await import("@/lib/db/replay/mock");
    vi.spyOn(mockReplay, "saveNotes").mockRejectedValueOnce(new Error("database down"));
    expect(await saveNotes("x")).toEqual({ error: "L’enregistrement a échoué. Réessayez." });
  });
});
