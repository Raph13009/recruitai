import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cvAnswer, matchAnswer, newAgency, newCandidate, PROFILE, type TestAgency } from "@/lib/ats/test-kit";
import type { ReplayStorage } from "@/lib/recording/storage";
import { filesOf, storedRecording, temporaryReplay, uploadPieces } from "@/lib/recording/test-kit";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn(), notFound: vi.fn() }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ host: "app.example.test" }) }));
const signedIn = vi.hoisted(() => ({ recruiter: null as unknown }));
vi.mock("@/lib/gemini/generate", () => ({
  generateGeminiJson: async (ask: { pdf?: unknown }) => (ask.pdf ? cvAnswer() : matchAnswer()),
}));
vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), after: vi.fn() }));
vi.mock("@/lib/auth/dal", () => ({ requireRecruiter: async () => signedIn.recruiter }));
const disk = vi.hoisted(() => ({ broken: "" }));
vi.mock("@/lib/recording/storage", async (original) => {
  const real = await original<typeof import("@/lib/recording/storage")>();
  return {
    ...real,
    replayStorage: () => {
      const storage = real.replayStorage()!;
      const remove: ReplayStorage["remove"] = async (keys) => {
        if (disk.broken && keys.some((k) => k.includes(disk.broken))) throw new Error("stockage indisponible");
        return storage.remove(keys);
      };
      return { ...storage, remove };
    },
  };
});

const cleanup = temporaryReplay();
vi.stubEnv("CRON_SECRET", "secret");
let db: typeof import("@/lib/db");
let ats: typeof import("@/lib/db/ats");
let replay: typeof import("@/lib/db/replay");
let actions: typeof import("@/app/actions/candidates");
let cron: typeof import("@/app/api/cron/recordings/route");
let storage: ReplayStorage;
let agency: TestAgency;

beforeAll(async () => {
  db = await import("@/lib/db");
  ats = await import("@/lib/db/ats");
  replay = await import("@/lib/db/replay");
  actions = await import("@/app/actions/candidates");
  cron = await import("@/app/api/cron/recordings/route");
  storage = (await import("@/lib/recording/storage")).replayStorage()!;
});
beforeEach(async () => {
  disk.broken = "";
  agency = await newAgency("owner");
  signedIn.recruiter = agency.recruiter;
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());
afterAll(cleanup);

/** A candidate with a CV file, an interview with a report and a video, and an interview from before the candidates. */
async function wholeCandidate(email = "lea@example.test") {
  const { candidate, application } = await newCandidate(agency, { email, cv: null });
  const file_key = `cvs/${agency.agencyId}/${candidate.id}/cv-1.pdf`;
  await storage.put(file_key, new Uint8Array([1]), "application/pdf");
  await ats.addCv({
    id: crypto.randomUUID(), agency_id: agency.agencyId, candidate_id: candidate.id, filename: "cv.pdf", size_bytes: 1,
    file_key, first_name: null, last_name: null, profile: PROFILE, created_at: new Date().toISOString(),
  });
  const input = { jobId: agency.job.id, candidateEmail: email };
  const linked = (await db.createSession(agency.agencyId, { ...input, applicationId: application.id }))!;
  const older = (await db.createSession(agency.agencyId, input))!;
  await db.appendTranscript(linked.token, [{ role: "candidate", text: "Bonjour" }]);
  await db.completeSession(linked.token, "completed");
  const recording = await storedRecording({ ...agency, sessionId: linked.id });
  await uploadPieces(recording, [1, 2]);
  return { candidate, application, file_key, sessions: [linked, older], recording };
}
type Whole = Awaited<ReturnType<typeof wholeCandidate>>;
const cvFiles = async (c: Whole) => storage.list(`cvs/${agency.agencyId}/${c.candidate.id}/`);
const sessionsLeft = async (c: Whole) =>
  (await Promise.all(c.sessions.map((s) => db.getSession(agency.agencyId, s.id)))).filter(Boolean).length;

async function expectErased(c: Whole) {
  expect(await ats.getCandidate(agency.agencyId, c.candidate.id)).toBeNull();
  expect(await ats.getApplication(agency.agencyId, c.application.id)).toBeNull();
  expect(await ats.listCvs(agency.agencyId, [c.candidate.id])).toEqual([]);
  expect(await sessionsLeft(c)).toBe(0);
  expect(await db.getTranscript(c.sessions[0].id)).toEqual([]);
  expect(await cvFiles(c)).toEqual([]);
  expect(await filesOf(c.recording)).toEqual([]);
}
async function expectKept(c: Whole) {
  expect(await ats.getCandidate(agency.agencyId, c.candidate.id)).toMatchObject({ id: c.candidate.id });
  expect(await sessionsLeft(c)).toBe(2);
}

const run = async () => {
  const res = await cron.GET(new Request("http://localhost/x", { headers: { authorization: "Bearer secret" } }));
  return { status: res.status, body: await res.json() };
};

describe("eraseCandidate", () => {
  it("erases everything about the person, and nothing else", async () => {
    const [gone, kept] = [await wholeCandidate(), await wholeCandidate("autre@example.test")];
    expect(await actions.eraseCandidate(gone.candidate.id)).toEqual({ ok: true });
    await expectErased(gone);
    await expectKept(kept);
    expect(await cvFiles(kept)).toHaveLength(1);
    expect(await filesOf(kept.recording)).toHaveLength(2);
    expect((await actions.eraseCandidate(gone.candidate.id)).error).toMatch(/introuvable/);
  });

  it("is reserved to the people who manage the agency", async () => {
    const c = await wholeCandidate();
    signedIn.recruiter = { ...agency.recruiter, role: "member" };
    expect((await actions.eraseCandidate(c.candidate.id)).error).toMatch(/responsable/);
    await expectKept(c);
  });

  it.each(["interviews/", "cvs/"])("does not claim success when files stay in %s, and can be tried again", async (folder) => {
    const c = await wholeCandidate();
    disk.broken = folder;
    expect(await actions.eraseCandidate(c.candidate.id)).toMatchObject({ ok: false, error: expect.stringMatching(/pas pu/) });
    await expectKept(c);
    disk.broken = "";
    expect(await actions.eraseCandidate(c.candidate.id)).toEqual({ ok: true });
    await expectErased(c);
  });
});

describe("what arrives during an erasure", () => {
  const importing = async (c: Whole) => {
    const { importCv } = await import("@/lib/ats/import");
    return importCv(agency.agencyId, { name: "a.pdf", bytes: new TextEncoder().encode("%PDF-1") }, agency.job.id).then((r) => {
      expect(r.status, c.candidate.id).toBe("failed");
    });
  };
  const inviting = async (c: Whole) => {
    const { createLink } = await import("@/lib/ats/candidates");
    const link = await createLink({
      application: c.application, candidate: c.candidate, job: agency.job, maxAttempts: 1,
      identity: { civility: null, first_name: "Léa", last_name: "Martin" },
    });
    expect(link).toBeNull();
  };

  it.each([
    ["an invitation, at the start", "listApplications", inviting], ["an invitation, at the end", "deleteCandidate", inviting],
    ["a CV, at the start", "listApplications", importing], ["a CV, at the end", "deleteCandidate", importing],
  ] as const)("is refused and leaves nothing: %s", async (_, method, arrive) => {
    const { mockAts } = await import("@/lib/db/ats/mock");
    const c = await wholeCandidate("lea.martin@example.test");
    const real = mockAts[method] as (...args: unknown[]) => Promise<never>;
    vi.spyOn(mockAts, method).mockImplementationOnce(async (...args: unknown[]) => {
      await arrive(c);
      return real(...args);
    });
    expect(await actions.eraseCandidate(c.candidate.id)).toEqual({ ok: true });
    await expectErased(c);
    expect(await db.listSessions(agency.agencyId)).toEqual([]);
    expect(await ats.listCandidates(agency.agencyId)).toEqual([]);
    expect(await storage.list(`cvs/${agency.agencyId}/`)).toEqual([]);
  });

  // The check comes before the mark, and the writing after: whoever writes last must clean up.
  it.each([
    ["an invitation", "session"], ["a CV", "cv"],
  ])("cleans up after itself when the erasure starts in the middle of %s", async (_, kind) => {
    const { mockAts } = await import("@/lib/db/ats/mock");
    const c = await wholeCandidate("lea.martin@example.test");
    let erased: unknown;
    const erase = async () => { erased = await actions.eraseCandidate(c.candidate.id); };
    if (kind === "cv") {
      const real = mockAts.addCv;
      vi.spyOn(mockAts, "addCv").mockImplementationOnce(async (cv) => { await erase(); return real(cv); });
      await importing(c);
    } else {
      const real = mockAts.updateCandidate;
      vi.spyOn(mockAts, "updateCandidate").mockImplementationOnce(async (...args) => {
        const saved = await real(...args);
        await erase();
        return saved;
      });
      await inviting(c);
    }
    expect(erased).toEqual({ ok: true });
    await expectErased(c);
    expect(await db.listSessions(agency.agencyId)).toEqual([]);
    expect(await storage.list(`cvs/${agency.agencyId}/`)).toEqual([]);
  });

  it("cannot change a person whose erasure failed, and the daily job finishes it", async () => {
    const c = await wholeCandidate();
    disk.broken = "cvs/";
    expect((await actions.eraseCandidate(c.candidate.id)).ok).toBe(false);
    disk.broken = "";
    await inviting(c);
    expect((await actions.attachToJob(c.candidate.id, agency.job.id)).error).toMatch(/suppression/);
    expect((await actions.setArchived(c.candidate.id, true)).ok).toBe(false);
    const { reserveInvite } = await import("@/app/actions/sessions");
    const form = new FormData();
    for (const [k, v] of Object.entries({ jobId: agency.job.id, email: "lea@example.test", civility: "madame", last_name: "M" })) form.set(k, v);
    expect((await reserveInvite({}, form)).error).toMatch(/suppression/);
    form.set("jobId", agency.job.id);
    expect((await actions.addCandidate({}, form)).error).toMatch(/suppression/);
    expect((await run()).body.candidates).toEqual({ erased: 1, failed: 0 });
    await expectErased(c);
  });
});

it("still deletes a single interview", async () => {
  const c = await wholeCandidate();
  const { removeSession } = await import("@/app/actions/sessions");
  const form = new FormData();
  form.set("id", c.sessions[0].id);
  await removeSession(form);
  expect(await sessionsLeft(c)).toBe(1);
  expect(await ats.getApplication(agency.agencyId, c.application.id)).not.toBeNull();
});

describe("daily cleanup", () => {
  const lastSeen = (c: Whole, months: number) => {
    const date = new Date();
    date.setMonth(date.getMonth() - months);
    return ats.updateCandidate(agency.agencyId, c.candidate.id, { last_contact_at: date.toISOString() });
  };

  it("erases the candidates without contact for two years", async () => {
    const [old, recent] = [await wholeCandidate(), await wholeCandidate("recent@example.test")];
    await lastSeen(old, 25);
    await lastSeen(recent, 23);
    expect(await run()).toMatchObject({ status: 200, body: { purged: 0, candidates: { erased: 1, failed: 0 } } });
    await expectErased(old);
    await expectKept(recent);
  });

  it("tries again the next day, and still erases the others", async () => {
    const [stuck, next] = [await wholeCandidate(), await wholeCandidate("suivant@example.test")];
    await lastSeen(stuck, 30);
    await lastSeen(next, 25);
    disk.broken = stuck.file_key;
    expect((await run()).body.candidates).toEqual({ erased: 1, failed: 1 });
    await expectKept(stuck);
    await expectErased(next);
    disk.broken = "";
    expect((await run()).body.candidates).toEqual({ erased: 1, failed: 0 });
    await expectErased(stuck);
  });

  it("keeps a person who came back during the cleanup", async () => {
    const c = await wholeCandidate();
    const { mockAts } = await import("@/lib/db/ats/mock");
    vi.spyOn(mockAts, "listCandidatesToErase").mockResolvedValueOnce([c.candidate]);
    expect((await run()).body.candidates).toEqual({ erased: 0, failed: 0 });
    await expectKept(c);
  });

  it("cleans the videos when the candidates cannot be read, and the reverse", async () => {
    const { mockAts } = await import("@/lib/db/ats/mock");
    const { mockReplay } = await import("@/lib/db/replay/mock");
    const c = await wholeCandidate();
    await replay.updateRecording(c.recording.id, { expires_at: "2026-01-01T00:00:00.000Z" }, ["recording"]);
    vi.spyOn(mockAts, "listCandidatesToErase").mockRejectedValueOnce(new Error("base indisponible"));
    expect((await run()).status).toBe(500);
    expect(await filesOf(c.recording)).toEqual([]);

    await lastSeen(c, 25);
    vi.spyOn(mockReplay, "listRecordings").mockRejectedValueOnce(new Error("base indisponible"));
    expect((await run()).status).toBe(500);
    await expectErased(c);
  });

  it("removes the CV files without a record, once their import is over", async () => {
    const c = await wholeCandidate();
    const [old, recent] = [`cvs/${agency.agencyId}/x/old.pdf`, `cvs/${agency.agencyId}/x/recent.pdf`];
    for (const key of [old, recent]) await storage.put(key, new Uint8Array([1]), "application/pdf");
    const { utimesSync } = await import("node:fs");
    const { dataFile } = await import("@/lib/data-dir");
    for (const key of [old, c.file_key]) utimesSync(dataFile(key), new Date(0), new Date(0));
    expect((await run()).body).toMatchObject({ orphans: 0, cv_files: { erased: 1 } });
    expect((await storage.list(`cvs/${agency.agencyId}/`)).map((o) => o.key).sort()).toEqual([c.file_key, recent].sort());

    // Without an answer from the database, every file would look unknown.
    const { mockAts } = await import("@/lib/db/ats/mock");
    vi.spyOn(mockAts, "knownCvFiles").mockRejectedValueOnce(new Error("base indisponible"));
    expect((await run()).status).toBe(500);
    expect(await cvFiles(c)).toHaveLength(1);
    await storage.remove([recent]);
  });

  it("erases the old interviews of people without a record", async () => {
    const { mockDb } = await import("@/lib/db/mock");
    const create = async (patch: object, input: object = {}) => {
      const { id } = (await db.createSession(agency.agencyId, { jobId: agency.job.id, ...input }))!;
      Object.assign(mockDb().sessions.find((s) => s.id === id)!, patch);
      return id;
    };
    const c = await wholeCandidate();
    const long = { created_at: "2020-01-01T00:00:00.000Z" };
    const old = await create(long);
    const kept = [
      await create({}), await create({ ...long, completed_at: new Date().toISOString() }),
      await create({ ...long, started_at: new Date().toISOString() }),
      // With a record, the last contact of the person decides.
      await create(long, { applicationId: c.application.id }),
    ];
    const recording = await storedRecording({ ...agency, sessionId: old });
    await uploadPieces(recording, [1]);

    disk.broken = old;
    expect((await run()).body.interviews).toEqual({ erased: 0, failed: 1 });
    expect(await db.getSession(agency.agencyId, old)).not.toBeNull();
    disk.broken = "";
    expect((await run()).body.interviews).toEqual({ erased: 1, failed: 0 });
    expect(await db.getSession(agency.agencyId, old)).toBeNull();
    expect(await filesOf(recording)).toEqual([]);
    for (const id of kept) expect(await db.getSession(agency.agencyId, id)).not.toBeNull();
  });
});
