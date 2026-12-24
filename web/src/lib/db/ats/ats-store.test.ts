import { randomUUID } from "node:crypto";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { DuplicateEmailError, type Application, type Candidate, type CandidateCv } from "@/lib/db/ats/types";
import type { Job } from "@/lib/db/types";

vi.mock("server-only", () => ({}));

// Runs on the demo store. With USE_MOCK_DB=false and the SUPABASE_* variables, the same tests check the real one.
let db: typeof import("@/lib/db");
let ats: typeof import("@/lib/db/ats");
let job: Job;
let agencyId: string;
let otherAgency: string;

const newAgency = async () => (await db.createAgencyWithRecruiter({
  agencyName: "Ats", fullName: "Owner", email: `ats-${randomUUID()}@example.test`, password: "password-ok",
}))!.agency_id;

beforeAll(async () => {
  process.env.USE_MOCK_DB ??= "true";
  process.env.MOCK_DB_PERSIST = "false";
  process.env.SESSION_SECRET ??= "test-session-secret-with-entropy-xx";
  db = await import("@/lib/db");
  ats = await import("@/lib/db/ats");
});
beforeEach(async () => {
  agencyId = await newAgency();
  otherAgency = await newAgency();
  job = (await db.listJobs(agencyId))[0];
});

const T = "2027-01-01T10:00:00.000Z";
const candidate = (patch: Partial<Candidate> = {}): Candidate => ({
  id: randomUUID(), agency_id: agencyId, email: `${randomUUID()}@example.test`, civility: null, first_name: "Léa",
  last_name: "Martin", phone: null, created_at: T, last_contact_at: T, archived_at: null, erasing_at: null, ...patch,
});
const cvOf = (c: Candidate, patch: Partial<CandidateCv> = {}): CandidateCv => ({
  id: randomUUID(), agency_id: c.agency_id, candidate_id: c.id, filename: "cv.pdf", size_bytes: 3, file_key: null, first_name: null, last_name: null,
  profile: { experiences: [], education: [], skills: ["Excel"], languages: [] }, created_at: T, ...patch,
});
const applicationOf = (c: Candidate, patch: Partial<Application> = {}): Application => ({
  id: randomUUID(), agency_id: c.agency_id, candidate_id: c.id, job_id: job.id, job_title: job.title, stage: "to_qualify",
  match: null, match_started_at: null, created_at: T, stage_changed_at: T, ...patch,
});
const sameMoment = (a: string | null | undefined, b: string) => expect(Date.parse(a ?? "")).toBe(Date.parse(b));

describe("candidates", () => {
  it("has one record per e-mail and agency, and any number without e-mail", async () => {
    const email = `${randomUUID()}@example.test`;
    const first = await ats.createCandidate(candidate({ email }));
    await expect(ats.createCandidate(candidate({ email }))).rejects.toBeInstanceOf(DuplicateEmailError);
    await ats.createCandidate(candidate({ email, agency_id: otherAgency }));
    await ats.createCandidate(candidate({ email: null }));
    const last = await ats.createCandidate(candidate({ email: null }));
    await expect(ats.updateCandidate(agencyId, last.id, { email })).rejects.toBeInstanceOf(DuplicateEmailError);
    expect((await ats.updateCandidate(agencyId, first.id, { email, phone: "06" }))?.phone).toBe("06");
    expect((await ats.findCandidateByEmail(agencyId, email.toUpperCase()))?.id).toBe(first.id);
    expect(await ats.listCandidates(agencyId)).toHaveLength(3);
  });

  it("lists by latest contact, with or without the archived ones", async () => {
    const old = await ats.createCandidate(candidate({ last_contact_at: "2026-01-01T00:00:00.000Z" }));
    const recent = await ats.createCandidate(candidate({ last_contact_at: "2027-01-02T00:00:00.000Z" }));
    const archived = await ats.createCandidate(candidate({ archived_at: T }));
    const ids = async (filter?: Parameters<typeof ats.listCandidates>[1]) =>
      (await ats.listCandidates(agencyId, filter)).map((c) => c.id);
    expect(await ids()).toEqual([recent.id, archived.id, old.id]);
    expect(await ids({ archived: false })).toEqual([recent.id, old.id]);
    expect(await ids({ archived: true })).toEqual([archived.id]);
    expect(await ids({ ids: [old.id, recent.id, randomUUID()] })).toEqual([recent.id, old.id]);
    expect(await ids({ ids: [] })).toEqual([]);
  });

  it("finds the oldest contacts of every agency", async () => {
    const long = await ats.createCandidate(candidate({ last_contact_at: "2001-01-01T00:00:00.000Z" }));
    const longer = await ats.createCandidate(candidate({ agency_id: otherAgency, last_contact_at: "2000-01-01T00:00:00.000Z" }));
    const found = (limit: number) => ats.listCandidatesToErase("2001-01-01T00:00:01.000Z", limit);
    expect((await found(10)).map((c) => c.id)).toEqual([longer.id, long.id]);
    expect((await found(1)).map((c) => c.id)).toEqual([longer.id]);
    for (const c of [long, longer]) await ats.deleteCandidate(c.agency_id, c.id);
  });
});

describe("a candidate being completed or erased", () => {
  it("fills only what is empty at that moment", async () => {
    const c = await ats.createCandidate(candidate({ first_name: "Léa", last_name: null }));
    await ats.fillCandidate(otherAgency, c.id, { phone: "01 02 03 04 05" });
    await ats.fillCandidate(agencyId, c.id, { first_name: "Autre", last_name: "Martin", civility: "madame", phone: null });
    expect(await ats.getCandidate(agencyId, c.id)).toMatchObject({
      first_name: "Léa", last_name: "Martin", civility: "madame", phone: null,
    });
  });

  it("fills an e-mail only when it is free", async () => {
    const [empty, owner] = [await ats.createCandidate(candidate({ email: null })), await ats.createCandidate(candidate())];
    await expect(ats.fillCandidate(agencyId, empty.id, { email: owner.email })).rejects.toBeInstanceOf(DuplicateEmailError);
    const email = `free-${randomUUID()}@example.test`;
    await ats.fillCandidate(agencyId, empty.id, { email });
    await ats.fillCandidate(agencyId, empty.id, { email: `other-${email}` });
    expect((await ats.getCandidate(agencyId, empty.id))?.email).toBe(email);
  });

  it("changes nothing after the mark, and finds it again", async () => {
    const c = await ats.createCandidate(candidate({ phone: null }));
    expect(await ats.startErasing(otherAgency, c.id)).toBeNull();
    // Seen since this date: kept.
    expect(await ats.startErasing(agencyId, c.id, "2026-12-31T00:00:00.000Z")).toBeNull();
    expect((await ats.getCandidate(agencyId, c.id))?.erasing_at).toBeNull();
    expect((await ats.startErasing(agencyId, c.id))?.erasing_at).toBeTruthy();
    expect(await ats.updateCandidate(agencyId, c.id, { last_name: "Autre" })).toBeNull();
    await ats.fillCandidate(agencyId, c.id, { phone: "01 02 03 04 05" });
    expect(await ats.getCandidate(agencyId, c.id)).toMatchObject({ last_name: "Martin", phone: null });
    // Already started: the date no longer matters.
    expect(await ats.startErasing(agencyId, c.id, "2000-01-01T00:00:00.000Z")).not.toBeNull();
    expect((await ats.listCandidatesToErase("2000-01-01T00:00:00.000Z", 100)).map((r) => r.id)).toContain(c.id);
    await ats.deleteCandidate(agencyId, c.id);
  });

  it("knows the files that a CV uses", async () => {
    const c = await ats.createCandidate(candidate());
    const keys = Array.from({ length: 70 }, (_, i) => `cvs/${agencyId}/${c.id}/${i}-${randomUUID()}.pdf`);
    await ats.addCv(cvOf(c, { file_key: keys[69] }));
    expect(await ats.knownCvFiles(keys)).toEqual(new Set([keys[69]]));
    expect(await ats.knownCvFiles([])).toEqual(new Set());
  });

  it("finds the interviews without a record, by e-mail and by age", async () => {
    const email = `a_b%${randomUUID()}@example.test`;
    const application = await ats.createApplication(applicationOf(await ats.createCandidate(candidate())));
    const create = (candidateEmail: string, applicationId?: string) =>
      db.createSession(agencyId, { jobId: job.id, candidateEmail, applicationId });
    const found = (await create(email))!;
    await create(email, application.id);
    await create(email.replace("_", "x").replace("%", "yy"));
    expect((await ats.listSessionsWithoutRecord(agencyId, email)).map((s) => s.id)).toEqual([found.id]);
    expect(await ats.listSessionsWithoutRecord(otherAgency, email)).toEqual([]);
    const old = async (before: string) => (await ats.listOldSessionsWithoutRecord(before, 1000)).map((s) => s.id);
    const tomorrow = new Date(Date.now() + 86_400_000).toISOString();
    expect(await old(tomorrow)).toContain(found.id);
    expect(await old(new Date(Date.now() - 86_400_000).toISOString())).not.toContain(found.id);
    await db.markStarted(found.token, "audio", "demo");
    expect(await old(tomorrow)).toContain(found.id);
  });
});

describe("applications", () => {
  it("has one application per job, and one spontaneous", async () => {
    const c = await ats.createCandidate(candidate());
    const first = await ats.createApplication(applicationOf(c));
    expect((await ats.createApplication(applicationOf(c))).id).toBe(first.id);
    const spontaneous = await ats.createApplication(applicationOf(c, { job_id: null, job_title: null }));
    expect((await ats.createApplication(applicationOf(c, { job_id: null, job_title: null }))).id).toBe(spontaneous.id);
    const ids = async (filter: Parameters<typeof ats.listApplications>[1]) =>
      (await ats.listApplications(agencyId, filter)).map((a) => a.id).sort();
    expect(await ids({ jobId: job.id })).toEqual([first.id]);
    expect(await ids({ spontaneous: true })).toEqual([spontaneous.id]);
    expect(await ids({ candidateIds: [c.id] })).toEqual([first.id, spontaneous.id].sort());
  });

  it("changes the stage only from the expected one", async () => {
    const { id } = await ats.createApplication(applicationOf(await ats.createCandidate(candidate())));
    expect(await ats.updateApplication(agencyId, id, { stage: "selected" }, "interview_sent")).toBeNull();
    expect((await ats.updateApplication(agencyId, id, { stage: "selected" }, "to_qualify"))?.stage).toBe("selected");
  });

  it("reads several hundred candidates at once", async () => {
    const all = await Promise.all(Array.from({ length: 230 }, async () => {
      const c = await ats.createCandidate(candidate());
      await ats.createApplication(applicationOf(c));
      await ats.addCv(cvOf(c));
      return c.id;
    }));
    expect(await ats.listCandidates(agencyId, { ids: all })).toHaveLength(230);
    expect(await ats.listCvs(agencyId, all)).toHaveLength(230);
    expect(await ats.listApplications(agencyId, { candidateIds: all })).toHaveLength(230);
  }, 60_000);
});

describe("links", () => {
  it("keeps the dates of a link and lists the newest first", async () => {
    const application = await ats.createApplication(applicationOf(await ats.createCandidate(candidate())));
    const create = () => db.createSession(agencyId, { jobId: job.id, applicationId: application.id, expiresAt: T });
    const first = (await create())!;
    await new Promise((r) => setTimeout(r, 5));
    const second = (await create())!;
    sameMoment(first.expires_at, T);
    expect(first.application_id).toBe(application.id);
    expect((await ats.listSessionsOfApplications(agencyId, [application.id])).map((s) => s.id)).toEqual([second.id, first.id]);
    const later = "2027-02-01T10:00:00.000Z";
    sameMoment((await ats.updateLink(agencyId, first.id, { expires_at: later }))?.expires_at, later);
    sameMoment((await ats.updateLink(agencyId, first.id, { revoked_at: later }))?.revoked_at, later);
    sameMoment((await db.getSessionByToken(first.token))?.revoked_at, later);
  });

  it("does not limit a link without a candidate", async () => {
    const session = await db.createSession(agencyId, { jobId: job.id });
    expect(session).toMatchObject({ application_id: null, expires_at: null, revoked_at: null });
  });
});

it("deletes a candidate with the CVs and applications, but not the interviews", async () => {
  const c = await ats.createCandidate(candidate());
  const cv = await ats.addCv(cvOf(c));
  const newer = await ats.addCv(cvOf(c, { created_at: "2027-01-03T00:00:00.000Z" }));
  expect((await ats.listCvs(agencyId, [c.id])).map((row) => row.id)).toEqual([newer.id, cv.id]);
  await ats.deleteCv(agencyId, newer.id);
  const application = await ats.createApplication(applicationOf(c));
  const session = await db.createSession(agencyId, { jobId: job.id, applicationId: application.id });
  expect(await ats.deleteCandidate(agencyId, c.id)).toBe(true);
  expect(await ats.deleteCandidate(agencyId, c.id)).toBe(false);
  expect(await ats.listCvs(agencyId, [c.id])).toEqual([]);
  expect(await ats.getApplication(agencyId, application.id)).toBeNull();
  expect((await db.getSession(agencyId, session!.id))?.application_id).toBeNull();
  await expect(ats.addCv(cvOf(c))).rejects.toThrow();
});

it("shows and changes nothing of another agency", async () => {
  const c = await ats.createCandidate(candidate());
  await ats.addCv(cvOf(c));
  const application = await ats.createApplication(applicationOf(c));
  const session = await db.createSession(agencyId, { jobId: job.id, applicationId: application.id });
  expect(await ats.getCandidate(otherAgency, c.id)).toBeNull();
  expect(await ats.findCandidateByEmail(otherAgency, c.email!)).toBeNull();
  expect(await ats.listCandidates(otherAgency, { ids: [c.id] })).toEqual([]);
  expect(await ats.updateCandidate(otherAgency, c.id, { last_name: "Volé" })).toBeNull();
  expect(await ats.deleteCandidate(otherAgency, c.id)).toBe(false);
  expect(await ats.listCvs(otherAgency, [c.id])).toEqual([]);
  expect(await ats.getApplication(otherAgency, application.id)).toBeNull();
  expect(await ats.updateApplication(otherAgency, application.id, { stage: "rejected" })).toBeNull();
  for (const filter of [{ jobId: job.id }, { candidateIds: [c.id] }]) {
    expect(await ats.listApplications(otherAgency, filter)).toEqual([]);
  }
  expect(await ats.listSessionsOfApplications(otherAgency, [application.id])).toEqual([]);
  expect(await ats.updateLink(otherAgency, session!.id, { revoked_at: T })).toBeNull();
  expect((await ats.getCandidate(agencyId, c.id))?.last_name).toBe("Martin");
});
