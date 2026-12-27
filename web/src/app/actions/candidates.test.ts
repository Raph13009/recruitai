import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { formOf, matchAnswer, newAgency, newCandidate, type TestAgency } from "@/lib/ats/test-kit";
import { STAGES } from "@/lib/ats/stages";
import { temporaryReplay } from "@/lib/recording/test-kit";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn(), notFound: vi.fn() }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ host: "app.example.test" }) }));
const later = vi.hoisted(() => ({ tasks: [] as (() => unknown)[] }));
vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()), after: (task: () => unknown) => void later.tasks.push(task),
}));
const signedIn = vi.hoisted(() => ({ recruiter: null as unknown }));
vi.mock("@/lib/auth/dal", () => ({ requireRecruiter: async () => signedIn.recruiter }));
const gemini = vi.hoisted(() => ({ generateGeminiJson: vi.fn() }));
vi.mock("@/lib/gemini/generate", () => gemini);
const mail = vi.hoisted(() => ({ sendInviteEmail: vi.fn<(mail: object) => Promise<object>>(async () => ({ ok: true })) }));
vi.mock("@/lib/email/invite", () => mail);

const cleanup = temporaryReplay();
let db: typeof import("@/lib/db");
let ats: typeof import("@/lib/db/ats");
let actions: typeof import("@/app/actions/candidates");
let sessions: typeof import("@/app/actions/sessions");
let queries: typeof import("@/lib/ats/queries");
let mine: TestAgency;
let other: TestAgency;

beforeAll(async () => {
  db = await import("@/lib/db");
  ats = await import("@/lib/db/ats");
  actions = await import("@/app/actions/candidates");
  sessions = await import("@/app/actions/sessions");
  queries = await import("@/lib/ats/queries");
});
beforeEach(async () => {
  [mine, other] = [await newAgency(), await newAgency("owner")];
  signedIn.recruiter = mine.recruiter;
  later.tasks = [];
  gemini.generateGeminiJson.mockReset().mockResolvedValue(matchAnswer());
  mail.sendInviteEmail.mockClear();
});
afterEach(() => vi.restoreAllMocks());
afterAll(cleanup);

const person = { civility: "madame" as const, first_name: "Léa", last_name: "Martin" };
const add = (fields: Record<string, string>) => actions.addCandidate({}, formOf(fields));
const invite = (applicationId: string, fields: Record<string, string> = {}) =>
  actions.createInterviewLink({}, formOf({ applicationId, ...person, ...fields }));
const stageOf = async (id: string) => (await ats.getApplication(mine.agencyId, id))!.stage;
const link = async (id: string) => (await db.getSession(mine.agencyId, id))!;
const board = () => queries.loadBoard(mine.agencyId, mine.job.id);

describe("addCandidate", () => {
  it("creates the candidate on the job, with a clean e-mail", async () => {
    expect(await add({ jobId: mine.job.id, email: " Lea@Example.TEST ", first_name: "Léa" })).toMatchObject({ ok: true });
    expect(await board()).toMatchObject([
      { stage: "to_qualify", match: { state: "no_cv" }, candidate: { email: "lea@example.test", label: "Léa", civility: null } },
    ]);
  });

  it("attaches the candidate who already has this e-mail", async () => {
    await add({ email: "lea@example.test", ...person });
    expect((await add({ email: "LEA@example.test" })).fieldErrors?.email).toMatch(/Léa Martin/);
    expect(await add({ jobId: mine.job.id, email: "LEA@example.test", last_name: "Autre" })).toMatchObject({ ok: true });
    expect(await ats.listCandidates(mine.agencyId)).toMatchObject([{ last_name: "Martin" }]);
    expect(await board()).toHaveLength(1);
  });

  it("survives two requests at the same time", async () => {
    const all = await Promise.all([1, 2, 3].map(() => add({ jobId: mine.job.id, email: "lea@example.test" })));
    expect(all.every((r) => r.ok)).toBe(true);
    expect(await board()).toHaveLength(1);
  });

  it.each([
    [{ email: "" }, "email", /e-mail valide/], [{ email: "lea" }, "email", /e-mail valide/],
    [{ email: "lea@example.test", last_name: "M {0}" }, "last_name", /uniquement des lettres/],
    [{ email: "lea@example.test", civility: "docteur" }, "civility", /civilité/],
  ])("explains what is wrong: %j", async (fields, field, message) => {
    const result = await add(fields);
    expect(result.fieldErrors?.[field]).toMatch(message);
    expect(result.values?.email).toBe(fields.email);
    expect(await ats.listCandidates(mine.agencyId)).toEqual([]);
  });

  it("refuses a closed or foreign job", async () => {
    await db.setJobStatus(mine.agencyId, mine.job.id, "closed");
    for (const jobId of [mine.job.id, other.job.id, "x"]) {
      expect((await add({ jobId, email: "lea@example.test" })).error).toMatch(/introuvable ou fermé/);
    }
    expect(await ats.listCandidates(mine.agencyId)).toEqual([]);
  });
});

it("completes the record of a known candidate with what is typed, without replacing anything", async () => {
  await add({ email: "lea@example.test", last_name: "Martin" });
  await add({ jobId: mine.job.id, email: "lea@example.test", civility: "madame", first_name: "Léa", last_name: "Autre" });
  expect(await ats.listCandidates(mine.agencyId)).toMatchObject([person]);
});

it("counts a decision and a new job as a contact", async () => {
  const { candidate, application } = await newCandidate(mine, { spontaneous: true });
  const seen = async () => Date.parse((await ats.getCandidate(mine.agencyId, candidate.id))!.last_contact_at);
  for (const act of [
    () => actions.moveApplication(application.id, "selected"), () => actions.attachToJob(candidate.id, mine.job.id),
  ]) {
    await ats.updateCandidate(mine.agencyId, candidate.id, { last_contact_at: "2025-01-01T00:00:00.000Z" });
    expect(await act()).toEqual({ ok: true });
    expect(await seen()).toBeGreaterThan(Date.now() - 60_000);
  }
});

describe("updateCandidateDetails", () => {
  const update = (id: string, fields: Record<string, string>) => actions.updateCandidateDetails({}, formOf({ id, ...fields }));

  it("saves and empties fields", async () => {
    const { candidate } = await newCandidate(mine);
    expect(await update(candidate.id, { ...person, email: "", phone: "+33 6 12 34 56 78" })).toMatchObject({ ok: true });
    expect(await ats.getCandidate(mine.agencyId, candidate.id)).toMatchObject({
      ...person, email: null, phone: "+33 6 12 34 56 78",
    });
  });

  it("refuses the e-mail of another candidate and invalid values", async () => {
    await newCandidate(mine, { email: "pris@example.test" });
    const { candidate } = await newCandidate(mine);
    expect((await update(candidate.id, { email: "PRIS@example.test" })).fieldErrors?.email).toMatch(/déjà cet e-mail/);
    const wrong = await update(candidate.id, { email: "non", phone: "appelez-moi" });
    expect(wrong.fieldErrors?.email).toMatch(/e-mail valide/);
    expect(wrong.fieldErrors?.phone).toMatch(/téléphone valide/);
    expect(await ats.getCandidate(mine.agencyId, candidate.id)).toEqual(candidate);
  });
});

it("moves an application to any stage, and only to a stage", async () => {
  const { application } = await newCandidate(mine);
  for (const stage of [...STAGES].reverse()) {
    expect(await actions.moveApplication(application.id, stage)).toEqual({ ok: true });
    expect(await stageOf(application.id)).toBe(stage);
  }
  expect((await actions.moveApplication(application.id, "hired" as never)).ok).toBe(false);
});

it("attaches a candidate to an open job and compares the CV", async () => {
  const { candidate } = await newCandidate(mine, { spontaneous: true });
  await actions.setArchived(candidate.id, true);
  expect(await actions.attachToJob(candidate.id, mine.job.id)).toEqual({ ok: true });
  expect(await actions.attachToJob(candidate.id, mine.job.id)).toEqual({ ok: true });
  expect(later.tasks).toHaveLength(1);
  await later.tasks[0]();
  expect(await board()).toMatchObject([{ match: { state: "ready" }, candidate: { archived: false } }]);
  await db.setJobStatus(mine.agencyId, mine.job.id, "closed");
  expect((await actions.attachToJob(candidate.id, mine.job.id)).ok).toBe(false);
});

it("starts one comparison at a time", async () => {
  const { application } = await newCandidate(mine);
  await actions.refreshMatch(application.id);
  await actions.refreshMatch(application.id);
  expect(later.tasks).toHaveLength(1);
  const withoutCv = await newCandidate(mine, { cv: null });
  expect((await actions.refreshMatch(withoutCv.application.id)).error).toMatch(/CV/);
  const withoutJob = await newCandidate(mine, { spontaneous: true });
  expect((await actions.refreshMatch(withoutJob.application.id)).error).toMatch(/poste/);
});

it("lists every application of the agency on the candidates board", async () => {
  const { candidate } = await newCandidate(mine);
  expect(await queries.loadBoard(mine.agencyId, "all")).toMatchObject([
    { candidate: { id: candidate.id }, jobId: mine.job.id, jobTitle: mine.job.title, jobOpen: true },
  ]);
});

it("hides an archived candidate from the board, not from the list", async () => {
  const { candidate } = await newCandidate(mine);
  await actions.setArchived(candidate.id, true);
  expect(await board()).toEqual([]);
  expect(await queries.loadCandidates(mine.agencyId, { archived: false })).toEqual([]);
  expect(await queries.loadCandidates(mine.agencyId, { archived: true }))
    .toMatchObject([{ id: candidate.id, hasCv: true, jobs: [mine.job.title], archived: true }]);
  await actions.setArchived(candidate.id, false);
  expect(await board()).toHaveLength(1);
});

describe("interview links", () => {
  it("creates a link for 7 days, keeps the identity and moves the application", async () => {
    const { application, candidate } = await newCandidate(mine);
    await ats.updateCandidate(mine.agencyId, candidate.id, { last_contact_at: "2026-01-01T00:00:00.000Z" });
    const result = await invite(application.id);
    expect(result).toMatchObject({ email: candidate.email, greetedAs: "Léa", maxAttempts: 1 });
    const session = await link(result.sessionId!);
    expect(result.link).toBe(`https://app.example.test/interview/${session.token}`);
    expect(session).toMatchObject({
      application_id: application.id, candidate_civility: "madame", candidate_last_name: "Martin", candidate_email: candidate.email,
    });
    const days = (Date.parse(session.expires_at!) - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(6.9);
    expect(days).toBeLessThan(8.1);
    const saved = (await ats.getCandidate(mine.agencyId, candidate.id))!;
    expect(saved).toMatchObject(person);
    expect(Date.parse(saved.last_contact_at)).toBeGreaterThan(Date.now() - 60_000);
    expect(await board()).toMatchObject([{ stage: "interview_sent", link: { state: "active", sessionId: session.id } }]);
  });

  it.each([["0", false], ["91", false], ["1.5", false], ["1", true], ["90", true]])("accepts %s days: %s", async (days, accepted) => {
    const { application } = await newCandidate(mine);
    expect(Boolean((await invite(application.id, { days })).link)).toBe(accepted);
    expect(await stageOf(application.id)).toBe(accepted ? "interview_sent" : "to_qualify");
  });

  it("does not empty the record when the form is incomplete", async () => {
    const { candidate, application } = await newCandidate(mine);
    await ats.updateCandidate(mine.agencyId, candidate.id, person);
    const first = await invite(application.id, { first_name: "" });
    expect(await ats.getCandidate(mine.agencyId, candidate.id)).toMatchObject(person);
    await invite(application.id, { civility: "unspecified", first_name: "Léana" });
    expect(await ats.getCandidate(mine.agencyId, candidate.id)).toMatchObject({ ...person, first_name: "Léana" });
    // The interview keeps what was typed for it.
    expect(await link(first.sessionId!)).toMatchObject({ candidate_first_name: null, candidate_last_name: "Martin" });
  });

  it("needs an e-mail and an open job", async () => {
    const noEmail = await newCandidate(mine, { email: null });
    expect((await invite(noEmail.application.id)).error).toMatch(/e-mail/);
    const spontaneous = await newCandidate(mine, { spontaneous: true });
    expect((await invite(spontaneous.application.id)).error).toMatch(/poste ouvert/);
    const { application } = await newCandidate(mine);
    expect((await invite(application.id, { last_name: "" })).error).toMatch(/nom/);
    await db.setJobStatus(mine.agencyId, mine.job.id, "closed");
    expect((await invite(application.id)).error).toMatch(/poste ouvert/);
  });

  it.each(["selected", "rejected"] as const)("never changes « %s »", async (stage) => {
    const { application } = await newCandidate(mine);
    await actions.moveApplication(application.id, stage);
    const { sessionId } = await invite(application.id);
    expect(await stageOf(application.id)).toBe(stage);
    const { interviewEnded } = await import("@/lib/ats/candidates");
    await interviewEnded(await link(sessionId!));
    expect(await stageOf(application.id)).toBe(stage);
  });

  it("changes the expiry, brings an expired link back, and cancels for good", async () => {
    const { application } = await newCandidate(mine);
    const { sessionId } = await invite(application.id);
    const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
    await ats.updateLink(mine.agencyId, sessionId!, { expires_at: "2026-01-01T00:00:00.000Z" });
    expect(await board()).toMatchObject([{ link: { state: "expired" } }]);
    expect(await actions.changeLinkExpiry(sessionId!, inDays(10))).toEqual({ ok: true });
    expect((await link(sessionId!)).expires_at).toMatch(new RegExp(`^${inDays(10)}T2[12]:59:59`));
    for (const wrong of [inDays(-3), inDays(95), "demain", null as never]) {
      expect((await actions.changeLinkExpiry(sessionId!, wrong)).ok).toBe(false);
    }
    expect(await actions.revokeLink(sessionId!)).toEqual({ ok: true });
    expect(await actions.revokeLink(sessionId!)).toEqual({ ok: true });
    expect(await board()).toMatchObject([{ link: { state: "revoked" } }]);
    expect((await actions.changeLinkExpiry(sessionId!, inDays(5))).error).toMatch(/annulé/);
  });

  it("does not change a link that was used", async () => {
    const { application } = await newCandidate(mine);
    const { sessionId } = await invite(application.id);
    await db.completeSession((await link(sessionId!)).token, "completed");
    expect((await actions.revokeLink(sessionId!)).error).toMatch(/déjà eu lieu/);
    expect((await link(sessionId!)).revoked_at).toBeNull();
  });
});

describe("invitation from the job page", () => {
  const reserve = (fields: Record<string, string> = {}) =>
    sessions.reserveInvite({}, formOf({ jobId: mine.job.id, email: "Lea@Example.test", ...person, ...fields }));
  const send = (sessionId: string, fields = {}) => sessions.sendReservedInvite({}, formOf({ sessionId, ...fields }));

  it("uses the same candidate and the same expiry", async () => {
    const first = await reserve();
    // The newest link is the one shown: not in the same millisecond.
    await new Promise((r) => setTimeout(r, 5));
    await reserve({ last_name: "Dupont" });
    expect(await ats.listCandidates(mine.agencyId)).toMatchObject([{ email: "lea@example.test", last_name: "Dupont" }]);
    const [card] = await board();
    expect(card).toMatchObject({ stage: "interview_sent", link: { state: "active" } });
    expect(card.link!.sessionId).not.toBe(first.sessionId);
    expect((await link(first.sessionId!)).expires_at).toBeTruthy();
  });

  it("sends the real link, with its last day", async () => {
    const { sessionId } = await reserve();
    await send(sessionId!, { link: "https://evil.example.test/" });
    const session = await link(sessionId!);
    expect(mail.sendInviteEmail.mock.calls[0][0]).toMatchObject({
      interviewUrl: `https://app.example.test/interview/${session.token}`, expiresAt: session.expires_at,
    });
  });

  it.each([
    ["expired", { expires_at: "2026-01-01T00:00:00.000Z" }, /expiré/],
    ["cancelled", { revoked_at: "2026-01-01T00:00:00.000Z" }, /annulé/],
  ])("does not send a link that is %s", async (_, patch, message) => {
    const { sessionId } = await reserve();
    await ats.updateLink(mine.agencyId, sessionId!, patch);
    expect((await send(sessionId!)).error).toMatch(message);
    expect(mail.sendInviteEmail).not.toHaveBeenCalled();
  });

  it("notes the interview that the recruiter closes", async () => {
    const { sessionId } = await reserve();
    await sessions.closeSession(formOf({ id: sessionId! })).catch(() => {});
    expect(await board()).toMatchObject([{ stage: "interview_done", link: { endedEarly: true } }]);
  });
});

it("does nothing with the records of another agency", async () => {
  const { candidate, application } = await newCandidate(mine);
  const { sessionId } = await invite(application.id);
  const before = [await queries.loadCandidateFile(mine.agencyId, candidate.id), await link(sessionId!)];
  signedIn.recruiter = other.recruiter;

  const tomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
  const results = await Promise.all([
    actions.updateCandidateDetails({}, formOf({ id: candidate.id, last_name: "Volé" })),
    actions.moveApplication(application.id, "rejected"),
    actions.attachToJob(candidate.id, other.job.id),
    invite(application.id),
    actions.changeLinkExpiry(sessionId!, tomorrow),
    actions.revokeLink(sessionId!),
    actions.refreshMatch(application.id),
    actions.setArchived(candidate.id, true),
    actions.eraseCandidate(candidate.id),
    sessions.sendReservedInvite({}, formOf({ sessionId: sessionId! })),
  ]);
  for (const result of results) expect(result.error).toMatch(/introuvable|plus disponible/);
  expect(await queries.loadCandidateFile(other.agencyId, candidate.id)).toBeNull();
  expect(await queries.loadBoard(other.agencyId, mine.job.id)).toEqual([]);
  expect(await queries.loadCandidates(other.agencyId, { archived: false })).toEqual([]);

  // Nor with its own candidate on a job of another agency.
  const own = await newCandidate(other, { spontaneous: true });
  expect((await actions.attachToJob(own.candidate.id, mine.job.id)).ok).toBe(false);
  expect([await queries.loadCandidateFile(mine.agencyId, candidate.id), await link(sessionId!)]).toEqual(before);
});

it("refuses identifiers that are not identifiers", async () => {
  for (const id of ["", "x", "' or 1=1", null as never, { a: 1 } as never, randomUUID()]) {
    for (const result of [
      await actions.moveApplication(id, "selected"), await actions.attachToJob(id, mine.job.id), await actions.revokeLink(id),
      await actions.refreshMatch(id), await actions.setArchived(id, true),
    ]) expect(result.ok).toBe(false);
  }
});

it("shows the whole file of a candidate, even when the job is gone", async () => {
  // A second job of the catalogue, which the next synchronisation removes.
  const twin = (await db.upsertJob(mine.agencyId, { id: randomUUID(), facts: mine.job.facts, status: "open", create: true }))!;
  const { candidate, application } = await newCandidate({ ...mine, job: twin });
  await invite(application.id);
  await invite(application.id, { days: "30" });
  const file = (await queries.loadCandidateFile(mine.agencyId, candidate.id))!;
  expect(file).toMatchObject({
    candidate: { id: candidate.id, label: "Léa Martin" }, cv: { filename: "cv.pdf", hasFile: false },
    applications: [{ jobTitle: mine.job.title, jobOpen: true, stage: "interview_sent" }],
  });
  expect(file.applications[0].links).toHaveLength(2);
  await db.ensureStarterJobs(mine.agencyId);
  expect((await queries.loadCandidateFile(mine.agencyId, candidate.id))!.applications)
    .toMatchObject([{ jobId: null, jobTitle: mine.job.title, jobOpen: false, match: { state: "no_job" } }]);
});

it("creates the candidate from an interview that had none, with the name and the e-mail", async () => {
  const { attachSession } = await import("@/lib/ats/candidates");
  const orphan = (await db.createSession(mine.agencyId, {
    jobId: mine.job.id,
    candidateEmail: "Lea@Example.test",
    candidateLabel: "Léa Martin",
    candidate: person,
  }))!;
  expect(orphan.application_id).toBeNull();
  const linked = await attachSession(orphan);
  const [candidate] = await ats.listCandidates(mine.agencyId);
  expect(candidate).toMatchObject({ email: "lea@example.test", ...person });
  expect(linked.application_id).toBeTruthy();
  expect(await board()).toMatchObject([{ candidate: { id: candidate.id, label: "Léa Martin" }, stage: "interview_sent" }]);
  expect(await attachSession(linked)).toMatchObject({ id: linked.id, application_id: linked.application_id });
  expect(await ats.listCandidates(mine.agencyId)).toHaveLength(1);
});

it("fills an empty candidate record from the interview already linked to it", async () => {
  const { attachSession } = await import("@/lib/ats/candidates");
  const { candidate, application } = await newCandidate(mine, { email: "lea@example.test" });
  await ats.updateCandidate(mine.agencyId, candidate.id, { first_name: null, last_name: null, civility: null });
  const session = (await db.createSession(mine.agencyId, {
    jobId: mine.job.id, applicationId: application.id, candidateEmail: candidate.email ?? undefined, candidate: person,
  }))!;
  await attachSession(session);
  expect(await ats.getCandidate(mine.agencyId, candidate.id)).toMatchObject(person);
});
