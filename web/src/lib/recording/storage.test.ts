import { createServer, type Server } from "node:http";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { candidateFilesPrefix, pieceKey, replayStorage, videoKey } from "@/lib/recording/storage";

vi.mock("server-only", () => ({}));

const rec = { agency_id: "a1", session_id: "s1", id: "r1", mime_type: "video/mp4" as const };

const configureS3 = (endpoint: string) => {
  vi.stubEnv("REPLAY_S3_ENDPOINT", endpoint);
  vi.stubEnv("REPLAY_S3_REGION", "gra");
  vi.stubEnv("REPLAY_S3_BUCKET", "videos");
  vi.stubEnv("REPLAY_S3_ACCESS_KEY_ID", "key");
  vi.stubEnv("REPLAY_S3_SECRET_ACCESS_KEY", "secret");
};

afterEach(() => vi.unstubAllEnvs());

it("keeps the CVs away from the videos", async () => {
  const dir = mkdtempSync(path.join(tmpdir(), "cvs-"));
  vi.stubEnv("RECRUITAI_DATA_DIR", dir);
  const storage = replayStorage()!;
  const key = `${candidateFilesPrefix("a1", "c1")}cv.pdf`;
  const bytes = new TextEncoder().encode("%PDF-");
  await storage.put(key, bytes, "application/pdf");
  expect((await storage.list("cvs/a1/c1/")).map((o) => o.key)).toEqual([key]);
  expect(await storage.list("interviews/")).toEqual([]);
  for (const wrong of ["cvs/../store.json", "cvs/a1/../../x.pdf", "cvs/a1/c1/cv.exe", "store.json"]) {
    await expect(storage.put(wrong, bytes, "application/pdf")).rejects.toThrow();
    await expect(storage.get(wrong)).rejects.toThrow();
  }

  // The local stand-in for S3 has no sign-in: it must not give the CVs.
  const local = await import("@/app/api/recordings/local/[...key]/route");
  const ctx = { params: Promise.resolve({ key: key.split("/") }) };
  expect((await local.GET(new Request("http://localhost/x"), ctx)).status).toBe(404);
  expect((await local.PUT(new Request("http://localhost/x", { method: "PUT", body: "x" }), ctx)).status).toBe(404);
  expect(await storage.get(key)).toEqual(new Uint8Array(bytes));
  await storage.remove([key]);
  expect(await storage.list("cvs/a1/c1/")).toEqual([]);
  rmSync(dir, { recursive: true, force: true });
});

it("builds one folder per recording", () => {
  expect(pieceKey(rec, 1)).toBe("interviews/a1/s1/r1/parts/0001");
  expect(videoKey(rec)).toBe("interviews/a1/s1/r1/video.mp4");
});

describe("S3 driver", () => {
  let server: Server | null = null;
  afterEach(() => void server?.close());

  /** Small S3 stand-in: enough to check what we send and how we read the answers. */
  const fakeS3 = async (answer: (method: string, url: URL) => { status?: number; body?: string }) => {
    const seen: string[] = [];
    server = createServer((req, res) => {
      const url = new URL(req.url!, "http://s3");
      seen.push(`${req.method} ${url.pathname}`);
      const { status = 200, body = "" } = answer(req.method!, url);
      res.writeHead(status, { "content-type": "application/xml" }).end(body);
    });
    await new Promise<void>((done) => server!.listen(0, "127.0.0.1", done));
    configureS3(`http://127.0.0.1:${(server.address() as { port: number }).port}`);
    return seen;
  };

  it("signs a 30 minute upload link that any S3 provider accepts", async () => {
    configureS3("https://s3.gra.io.cloud.ovh.net");
    const url = new URL(await replayStorage()!.uploadUrl(pieceKey(rec, 1), "video/mp4", 1800));
    expect(url.origin).toBe("https://s3.gra.io.cloud.ovh.net");
    expect(url.pathname).toBe("/videos/interviews/a1/s1/r1/parts/0001");
    expect(url.searchParams.get("X-Amz-Expires")).toBe("1800");
    expect(url.search.toLowerCase()).not.toMatch(/x-amz-checksum|checksum-algorithm/);
  });

  it("lists every page of a folder", async () => {
    const page = (key: string, next?: string) =>
      `<ListBucketResult><IsTruncated>${Boolean(next)}</IsTruncated>` +
      (next ? `<NextContinuationToken>${next}</NextContinuationToken>` : "") +
      `<Contents><Key>${key}</Key><Size>5</Size><LastModified>2026-12-23T10:00:00.000Z</LastModified></Contents></ListBucketResult>`;
    await fakeS3((_, url) => ({
      body: url.searchParams.get("continuation-token") === "p2" ? page("b") : page("a", "p2"),
    }));
    expect(await replayStorage()!.list("interviews/")).toEqual([
      { key: "a", size: 5, modified: new Date("2026-12-23T10:00:00.000Z") },
      { key: "b", size: 5, modified: new Date("2026-12-23T10:00:00.000Z") },
    ]);
  });

  it("reports a file that could not be deleted, after trying the others", async () => {
    const seen = await fakeS3((_, url) => ({ status: url.pathname.endsWith("bad") ? 403 : 204 }));
    await expect(replayStorage()!.remove(["bad", "good"])).rejects.toThrow();
    expect(seen).toContain("DELETE /videos/good");
  });
});

describe("driver choice", () => {
  it("offers no storage in production when a setting is missing", () => {
    configureS3("https://s3.example.test");
    vi.stubEnv("REPLAY_S3_BUCKET", "");
    vi.stubEnv("NODE_ENV", "production");
    expect(replayStorage()).toBeNull();
  });
});

describe("local driver", () => {
  it("stores, lists, reads and deletes files", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "replay-"));
    vi.stubEnv("RECRUITAI_DATA_DIR", dir);
    const storage = replayStorage()!;
    const key = pieceKey(rec, 1);
    expect(await storage.list("interviews/a1/")).toEqual([]);
    await storage.put(key, new Uint8Array([1, 2, 3]), "video/mp4");
    await storage.put(videoKey(rec), new Uint8Array([4]), "video/mp4");
    expect((await storage.list("interviews/a1/s1/r1/")).map((o) => [o.key, o.size])).toEqual([
      [key, 3], [videoKey(rec), 1],
    ]);
    expect([...(await storage.get(key))]).toEqual([1, 2, 3]);
    expect(await storage.uploadUrl(key, "video/mp4", 1800)).toBe(`/api/recordings/local/${key}`);
    await storage.remove([key]);
    await storage.remove([key]);
    expect((await storage.list("interviews/")).map((o) => o.key)).toEqual([videoKey(rec)]);
    rmSync(dir, { recursive: true });
  });

  it("refuses a path outside the videos folder", async () => {
    const storage = replayStorage()!;
    await expect(storage.put("../store.json", new Uint8Array(), "video/mp4")).rejects.toThrow();
    await expect(storage.get("interviews/a/b/c/parts/../../x")).rejects.toThrow();
  });
});
