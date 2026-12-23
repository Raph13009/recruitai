import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { startedInterview, temporaryReplay } from "@/lib/recording/test-kit";

vi.mock("server-only", () => ({}));
const gemini = vi.hoisted(() => ({
  createLiveToken: vi.fn(async (input: { recorded: boolean }) => ({ token: "t", model: "m", config: { input } })),
}));
vi.mock("@/lib/gemini/token", () => gemini);

const cleanup = temporaryReplay();
for (const key of ["OPENAI_API_KEY", "TAVUS_API_KEY"]) vi.stubEnv(key, "");
vi.stubEnv("GEMINI_API_KEY", "test");
afterAll(cleanup);

let db: typeof import("@/lib/db");
let mockReplay: typeof import("@/lib/db/replay/mock").mockReplay;
let live: typeof import("./route");
let interview: Awaited<ReturnType<typeof startedInterview>>;

beforeAll(async () => {
  db = await import("@/lib/db");
  ({ mockReplay } = await import("@/lib/db/replay/mock"));
  live = await import("./route");
});
beforeEach(async () => {
  interview = await startedInterview(2);
  gemini.createLiveToken.mockClear();
});

const toldAsRecorded = async (recording?: { accepted: boolean; camera: boolean }) => {
  const res = await live.POST(
    new Request("http://localhost/x", { method: "POST", body: JSON.stringify({ recording }) }),
    { params: Promise.resolve({ token: interview.token }) },
  );
  expect(res.status).toBe(200);
  return gemini.createLiveToken.mock.calls[0][0].recorded;
};

it("tells the interviewer about a recording only when there is one", async () => {
  expect(await toldAsRecorded({ accepted: true, camera: true })).toBe(true);
});

it.each([
  ["a refusal", { accepted: false, camera: false }],
  ["no camera", { accepted: true, camera: false }],
  ["no question", undefined],
])("tells the interviewer that nothing is recorded: %s", async (_, choice) => {
  expect(await toldAsRecorded(choice)).toBe(false);
});

it("tells the interviewer that nothing is recorded on a closed job", async () => {
  await db.setJobStatus(interview.agencyId, interview.job.id, "closed");
  expect(await toldAsRecorded({ accepted: true, camera: true })).toBe(false);
});

it("tells the interviewer that nothing is recorded when the choice was not stored", async () => {
  vi.spyOn(mockReplay, "saveConsent").mockRejectedValueOnce(new Error("base indisponible"));
  expect(await toldAsRecorded({ accepted: true, camera: true })).toBe(false);
});
