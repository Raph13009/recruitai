import { afterEach, describe, expect, it, vi } from "vitest";
import type { ImportResult } from "@/lib/ats/views";
import { ImportQueue, MAX_CV_BYTES, refusalOf } from "@/lib/client/import-queue";

const pdf = (name: string) => new File(["%PDF-1.7 …"], name, { type: "application/pdf" });
const tick = () => new Promise((resolve) => setTimeout(resolve));
const statuses = (queue: ImportQueue) => queue.getItems().map((item) => item.status);

/** A server whose answers the test gives one by one. */
function manualServer() {
  const waiting: { name: string; answer: (result: ImportResult) => void; cut: () => void }[] = [];
  const send = (file: File) =>
    new Promise<ImportResult>((resolve, reject) =>
      waiting.push({ name: file.name, answer: resolve, cut: () => reject(new Error("network")) }),
    );
  return { waiting, send };
}

afterEach(() => vi.unstubAllGlobals());

describe("files refused in the browser", () => {
  it("accepts a PDF up to 4 MB, and judges the content rather than the name", async () => {
    expect(await refusalOf(pdf("cv.pdf"))).toBeNull();
    expect(await refusalOf(new File(["\n%PDF-1.4"], "cv"))).toBeNull();
    expect(await refusalOf(new File(["PK word"], "cv.pdf", { type: "application/pdf" }))).toMatch(/pas un PDF/);
    expect(await refusalOf(new File(["%PDF-", new Uint8Array(MAX_CV_BYTES)], "cv.pdf"))).toMatch(/4 Mo/);
  });
});

describe("ImportQueue", () => {
  it("sends three files at a time and does not send the refused ones", async () => {
    const { waiting, send } = manualServer();
    const queue = new ImportQueue(undefined, send);
    await queue.add([pdf("1"), new File(["x"], "word"), pdf("2"), pdf("3"), pdf("4")]);
    expect(statuses(queue)).toEqual(["sending", "refused", "sending", "sending", "waiting"]);

    waiting[1].answer({ status: "created", candidateId: "c2", label: "Deux", message: "Ajouté." });
    await tick();
    expect(waiting.map((w) => w.name)).toEqual(["1", "2", "3", "4"]);
    expect(queue.getItems()[2]).toMatchObject({ status: "created", candidateId: "c2", label: "Deux" });
  });

  it("goes on after a failure, then sends only the failed files again", async () => {
    const { waiting, send } = manualServer();
    const queue = new ImportQueue(undefined, send);
    await queue.add([pdf("1"), pdf("2")]);
    waiting[0].cut();
    waiting[1].answer({ status: "incomplete", message: "Sans e-mail." });
    await tick();
    expect(statuses(queue)).toEqual(["failed", "incomplete"]);
    expect(queue.getItems()[0].message).toMatch(/connexion/);

    queue.retry();
    expect(waiting.map((w) => w.name)).toEqual(["1", "2", "1"]);
    expect(queue.getItems()[0].message).toBeUndefined();
    waiting[2].answer({ status: "merged", message: "CV ajouté." });
    await tick();
    expect(statuses(queue)).toEqual(["merged", "incomplete"]);
  });

  it("tells its listeners about each change", async () => {
    const queue = new ImportQueue(undefined, async () => ({ status: "created", message: "Ajouté." }));
    const listener = vi.fn();
    const stop = queue.subscribe(listener);
    await queue.add([pdf("1")]);
    await tick();
    expect(listener.mock.calls.length).toBeGreaterThan(2);
    stop();
    listener.mockClear();
    queue.clear();
    expect(listener).not.toHaveBeenCalled();
    expect(queue.getItems()).toEqual([]);
  });

  it("explains an answer that is not a result", async () => {
    vi.stubGlobal("fetch", async () => new Response("<html>", { status: 502 }));
    const queue = new ImportQueue("job-1");
    await queue.add([pdf("1")]);
    await vi.waitFor(() => expect(queue.getItems()[0]).toMatchObject({ status: "failed", message: expect.stringMatching(/serveur/) }));
  });

  it("sends the file and the job", async () => {
    const fetch = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(async () =>
      Response.json({ status: "created", message: "Ajouté." }),
    );
    vi.stubGlobal("fetch", fetch);
    await new ImportQueue("job-1").add([pdf("cv.pdf")]);
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe("/api/recruiter/candidates/import");
    expect((init.body as FormData).get("jobId")).toBe("job-1");
    expect(((init.body as FormData).get("file") as File).name).toBe("cv.pdf");
  });
});
