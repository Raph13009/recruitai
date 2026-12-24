import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { validateMatch } from "@/lib/ats/match";
import { DEMO_IDS } from "@/lib/db/helpers";

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ host: "localhost:3000" }) }));

let dir: string;
const shared = globalThis as { __recruitaiDb?: unknown };
beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "seed-"));
  vi.stubEnv("USE_MOCK_DB", "true");
  vi.stubEnv("MOCK_DB_PERSIST", "true");
  vi.stubEnv("RECRUITAI_DATA_DIR", dir);
  shared.__recruitaiDb = undefined;
});
afterEach(() => {
  vi.unstubAllEnvs();
  shared.__recruitaiDb = undefined;
  rmSync(dir, { recursive: true, force: true });
});

const load = async () => ({
  db: await import("@/lib/db"), ats: await import("@/lib/db/ats"), queries: await import("@/lib/ats/queries"),
});

it("shows every situation on the board of the demo agency", async () => {
  const { db, ats, queries } = await load();
  const [job] = await db.listJobs(DEMO_IDS.agency);
  const applications = await ats.listApplications(DEMO_IDS.agency, { jobId: DEMO_IDS.job });
  expect(job).toBeDefined();
  expect(applications.length).toBeGreaterThanOrEqual(5);
  const board = await queries.loadBoard(DEMO_IDS.agency, DEMO_IDS.job);
  const levels = board.flatMap((c) => (c.match.state === "ready" ? [c.match.match.level] : []));
  expect(new Set(levels)).toEqual(new Set(["strong", "medium", "weak"]));
  expect(board.some((c) => c.match.state === "no_cv")).toBe(true);
  expect(board.some((c) => !c.candidate.email)).toBe(true);
  expect(board.map((c) => c.link?.state)).toEqual(expect.arrayContaining(["used", "expired", undefined]));
  expect(new Set(board.map((c) => c.stage))).toEqual(new Set(["to_qualify", "interview_sent", "interview_done"]));
  expect(board.every((c) => c.match.state !== "ready" || !c.match.stale)).toBe(true);
});

it("shows only matches that a real comparison could give", async () => {
  const { ats } = await load();
  for (const application of await ats.listApplications(DEMO_IDS.agency, { jobId: DEMO_IDS.job })) {
    if (!application.match) continue;
    const [cv] = await ats.listCvs(DEMO_IDS.agency, [application.candidate_id]);
    const { generated_at, ...match } = application.match;
    expect(validateMatch(match, cv.profile, match, new Date(generated_at))).toEqual(application.match);
  }
});

it("loads a file written before the candidates", async () => {
  const { db, ats } = await load();
  const token = (await db.listSessions(DEMO_IDS.agency))[0].token;
  const file = path.join(dir, "store.json");
  const old = JSON.parse(readFileSync(file, "utf8"));
  for (const table of ["candidates", "candidate_cvs", "applications"]) delete old[table];
  for (const s of old.sessions) for (const key of ["application_id", "expires_at", "revoked_at"]) delete s[key];
  writeFileSync(file, JSON.stringify(old));
  shared.__recruitaiDb = undefined;
  expect(await ats.listCandidates(DEMO_IDS.agency)).toEqual([]);
  expect(await db.getSessionByToken(token)).toMatchObject({ application_id: null, expires_at: null, revoked_at: null });
});

it("does not touch the jobs that did not change", async () => {
  const { db } = await load();
  await db.ensureStarterJobs(DEMO_IDS.agency);
  const before = await db.listJobs(DEMO_IDS.agency);
  await new Promise((r) => setTimeout(r, 5));
  await db.ensureStarterJobs(DEMO_IDS.agency);
  expect(await db.listJobs(DEMO_IDS.agency)).toEqual(before);
});
