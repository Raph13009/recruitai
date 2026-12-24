// The private database has no candidates: invitations work there as before, without any record.
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { formOf, newAgency, type TestAgency } from "@/lib/ats/test-kit";
import { temporaryReplay } from "@/lib/recording/test-kit";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn(), notFound: vi.fn() }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ host: "app.example.test" }) }));
vi.mock("@/lib/db", async (original) => ({ ...(await original<typeof import("@/lib/db")>()), usingPostgres: () => true }));
const signedIn = vi.hoisted(() => ({ recruiter: null as unknown }));
vi.mock("@/lib/auth/dal", () => ({ requireRecruiter: async () => signedIn.recruiter }));
const mail = vi.hoisted(() => ({ sendInviteEmail: vi.fn(async () => ({ ok: true })) }));
vi.mock("@/lib/email/invite", () => mail);

const cleanup = temporaryReplay();
let db: typeof import("@/lib/db");
let sessions: typeof import("@/app/actions/sessions");
let agency: TestAgency;

beforeAll(async () => {
  db = await import("@/lib/db");
  sessions = await import("@/app/actions/sessions");
});
beforeEach(async () => {
  agency = await newAgency();
  signedIn.recruiter = agency.recruiter;
});
afterAll(cleanup);

it("invites, sends and closes an interview", async () => {
  const invited = await sessions.reserveInvite({}, formOf({
    jobId: agency.job.id, email: "Lea@Example.test", civility: "madame", first_name: "Léa", last_name: "Martin",
  }));
  expect(invited).toMatchObject({ email: "lea@example.test", greetedAs: "Madame Martin", maxAttempts: 1 });
  const session = (await db.getSession(agency.agencyId, invited.sessionId!))!;
  expect(session).toMatchObject({
    application_id: null, candidate_email: "lea@example.test", candidate_last_name: "Martin", candidate_label: "Léa Martin",
  });
  expect(invited.link).toBe(`https://app.example.test/interview/${session.token}`);
  await sessions.sendReservedInvite({}, formOf({ sessionId: session.id }));
  expect(mail.sendInviteEmail).toHaveBeenCalledOnce();
  await sessions.closeSession(formOf({ id: session.id }));
  expect((await db.getSession(agency.agencyId, session.id))?.status).toBe("completed");
});

it("explains that the candidates are not available", async () => {
  const ats = await import("@/lib/db/ats");
  await expect(ats.listCandidates(agency.agencyId)).rejects.toThrow(/PostgreSQL privée/);
  expect(ats.candidatesAvailable()).toBe(false);
});
