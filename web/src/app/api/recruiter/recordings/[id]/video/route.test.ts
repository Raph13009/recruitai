import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import type { InterviewRecording } from "@/lib/db/types";
import { startedInterview, storedRecording, temporaryReplay } from "@/lib/recording/test-kit";

vi.mock("server-only", () => ({}));
const signedIn = vi.hoisted(() => ({ agencyId: "" as string | null }));
vi.mock("@/lib/auth/dal", () => ({
  getCurrentRecruiter: async () =>
    signedIn.agencyId ? { id: "r", role: "member", agency: { id: signedIn.agencyId, name: "x" } } : null,
}));

const cleanup = temporaryReplay();
afterAll(cleanup);

let interview: Awaited<ReturnType<typeof startedInterview>>;
beforeAll(async () => {
  interview = await startedInterview();
});

const open = async (agencyId: string | null, patch: Partial<InterviewRecording> = {}, id?: string) => {
  signedIn.agencyId = agencyId;
  const recording = await storedRecording(interview, { status: "ready", part: ++part, ...patch });
  const { GET } = await import("./route");
  return GET(new Request("http://localhost/x"), { params: Promise.resolve({ id: id ?? recording.id }) });
};
let part = 0;

it("sends a recruiter of the agency to the private link", async () => {
  const res = await open(interview.agencyId);
  expect(res.status).toBe(302);
  expect(res.headers.get("location")).toMatch(/\/api\/recordings\/local\/interviews\/.+\/video\.webm$/);
  expect(res.headers.get("cache-control")).toBe("private, no-store");
});

it("does not show a video to anybody else", async () => {
  expect((await open(randomUUID())).status).toBe(404);
  expect((await open(null)).status).toBe(401);
  expect((await open(interview.agencyId, {}, randomUUID())).status).toBe(404);
});

it.each([
  ["is not ready", { status: "processing" }], ["is deleted", { status: "deleted" }],
  ["is being deleted", { status: "deleting" }],
  ["has expired", { expires_at: new Date(Date.now() - 1_000).toISOString() }],
] as const)("gives 404 when the video %s", async (_, patch) => {
  expect((await open(interview.agencyId, patch)).status).toBe(404);
});
