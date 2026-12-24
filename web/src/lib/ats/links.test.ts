import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { newAgency, newCandidate, type TestAgency } from "@/lib/ats/test-kit";
import type { InterviewSession } from "@/lib/db/types";
import { temporaryReplay } from "@/lib/recording/test-kit";

vi.mock("server-only", () => ({}));
vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), after: vi.fn() }));

const cleanup = temporaryReplay();
for (const key of ["OPENAI_API_KEY", "TAVUS_API_KEY", "GEMINI_API_KEY"]) vi.stubEnv(key, "");

type Route = (req: Request, ctx: { params: Promise<{ token: string }> }) => Promise<Response>;
let db: typeof import("@/lib/db");
let ats: typeof import("@/lib/db/ats");
let recordings: typeof import("@/lib/recording/service");
const routes: Record<string, Route> = {};
let agency: TestAgency;
let session: InterviewSession;
let applicationId: string;

beforeAll(async () => {
  db = await import("@/lib/db");
  ats = await import("@/lib/db/ats");
  recordings = await import("@/lib/recording/service");
  routes.session = (await import("@/app/api/sessions/[token]/route")).GET;
  routes.live = (await import("@/app/api/sessions/[token]/live/route")).POST;
  routes.demo = (await import("@/app/api/sessions/[token]/demo/route")).POST;
  routes.memory = (await import("@/app/api/sessions/[token]/memory/route")).POST;
  routes.transcript = (await import("@/app/api/sessions/[token]/transcript/route")).POST;
  routes.complete = (await import("@/app/api/sessions/[token]/complete/route")).POST;
  routes.recording = (await import("@/app/api/sessions/[token]/recording/route")).POST;
  routes.report = (await import("@/app/api/sessions/[token]/report/route")).GET as Route;
});
beforeEach(async () => {
  agency = await newAgency();
  const { application } = await newCandidate(agency);
  applicationId = application.id;
  session = (await db.createSession(agency.agencyId, {
    jobId: agency.job.id, applicationId, expiresAt: new Date(Date.now() + 60_000).toISOString(),
  }))!;
});
afterAll(cleanup);

const BODIES: Record<string, unknown> = {
  live: {}, demo: { step: "start" }, memory: { name: "end_interview" }, complete: { reason: "completed" },
  transcript: { turns: [{ role: "candidate", text: "Bonjour" }] }, recording: { mime_type: "video/webm" },
};
const call = (name: string) =>
  routes[name](
    new Request("http://localhost/x", BODIES[name] ? { method: "POST", body: JSON.stringify(BODIES[name]) } : {}),
    { params: Promise.resolve({ token: session.token }) },
  );
const PAST = "2026-01-01T00:00:00.000Z";
const expire = () => ats.updateLink(agency.agencyId, session.id, { expires_at: PAST });
const revoke = () => ats.updateLink(agency.agencyId, session.id, { revoked_at: PAST });
const PATHS = ["session", "live", "demo", "memory", "transcript", "complete", "recording"];

describe.each([["expired", () => expire()], ["cancelled", () => revoke()]])("a link that is %s", (_, close) => {
  it.each(PATHS)("is refused by « %s », without a word on the job", async (path) => {
    await close();
    const res = await call(path);
    expect(res.status).toBe(410);
    const body = await res.text();
    expect(body).toContain("contacter l’agence");
    expect(body).not.toContain(agency.job.title);
  });

  it("shows a polite page", async () => {
    const { ClosedLink } = await import("@/app/interview/[token]/closed-link");
    expect(renderToStaticMarkup(ClosedLink())).toMatch(/n’est plus valable.*contacter l’agence/);
  });

  it("changes nothing", async () => {
    await close();
    for (const path of PATHS) await call(path);
    expect(await db.getSession(agency.agencyId, session.id)).toMatchObject({ status: "created", live_starts: 0, attempts_used: 0 });
    expect((await ats.getApplication(agency.agencyId, applicationId))?.stage).toBe("to_qualify");
  });
});

it("lets the candidate finish the call after the expiry, then read the report", async () => {
  expect((await call("live")).status).toBe(200);
  await expire();
  for (const path of ["session", "live", "demo", "memory", "transcript"]) expect((await call(path)).status, path).toBe(200);
  expect((await call("complete")).status).toBe(200);
  expect((await call("report")).status).toBe(200);
  expect((await ats.getApplication(agency.agencyId, applicationId))?.stage).toBe("interview_done");
});

it("expires when the candidate left without a word", async () => {
  await call("live");
  const hours = (n: number) => vi.useFakeTimers({ now: Date.now() + n * 3_600_000, toFake: ["Date"] });
  try {
    hours(1);
    expect((await call("live")).status).toBe(200);
    hours(1.1);
    for (const path of PATHS) expect((await call(path)).status, path).toBe(410);
  } finally {
    vi.useRealTimers();
  }
});

it("stops the call of a link that is cancelled", async () => {
  await call("live");
  await revoke();
  for (const path of PATHS) expect((await call(path)).status, path).toBe(410);
  expect(await recordings.finishRecording(session.token, "x", false)).toBe(false);
});

it("ends the interview even when the candidate record does not answer", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const { mockAts } = await import("@/lib/db/ats/mock");
  vi.spyOn(mockAts, "getApplication").mockRejectedValueOnce(new Error("base indisponible"));
  await call("live");
  expect((await call("complete")).status).toBe(200);
});

it("never limits the links created before the candidates", async () => {
  session = (await db.createSession(agency.agencyId, { jobId: agency.job.id }))!;
  expect((await call("session")).status).toBe(200);
  expect((await call("live")).status).toBe(200);
  expect((await call("complete")).status).toBe(200);
});
