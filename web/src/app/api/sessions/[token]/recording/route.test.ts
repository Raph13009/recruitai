import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { startedInterview, useTemporaryReplay } from "@/lib/recording/test-kit";

vi.mock("server-only", () => ({}));

const cleanup = useTemporaryReplay();
for (const key of ["GEMINI_API_KEY", "google_api_key", "OPENAI_API_KEY", "TAVUS_API_KEY"]) vi.stubEnv(key, "");
afterAll(cleanup);

let replay: typeof import("@/lib/db/replay");
let live: typeof import("../live/route");
let recording: typeof import("./route");
let interview: Awaited<ReturnType<typeof startedInterview>>;

beforeAll(async () => {
  replay = await import("@/lib/db/replay");
  live = await import("../live/route");
  recording = await import("./route");
});
beforeEach(async () => {
  interview = await startedInterview(2);
});

const post = (body: unknown) => new Request("http://localhost/x", { method: "POST", body: JSON.stringify(body) });
const ctx = () => ({ params: Promise.resolve({ token: interview.token }) });

it("stores the choice for the attempt that starts", async () => {
  const { completeSession } = await import("@/lib/db");
  await live.POST(post({ recording: { accepted: true, camera: true } }), ctx());
  await completeSession(interview.token, "completed");
  await live.POST(post({ recording: { accepted: false, camera: false } }), ctx());
  expect((await replay.listConsents(interview.sessionId)).map((c) => [c.attempt_number, c.accepted])).toEqual([
    [1, true], [2, false],
  ]);
});

it("stores nothing when the page did not ask", async () => {
  expect((await live.POST(post({}), ctx())).status).toBe(200);
  expect(await replay.listConsents(interview.sessionId)).toEqual([]);
});

it("starts a recording only after an accepted choice", async () => {
  expect((await recording.POST(post({ mime_type: "video/webm" }), ctx())).status).toBe(403);
  await live.POST(post({ recording: { accepted: true, camera: true } }), ctx());
  const res = await recording.POST(post({ mime_type: "video/webm" }), ctx());
  expect(res.status).toBe(200);
  expect((await res.json()).urls).toHaveLength(120);
  expect((await recording.POST(post({ mime_type: "video/avi" }), ctx())).status).toBe(400);
});
