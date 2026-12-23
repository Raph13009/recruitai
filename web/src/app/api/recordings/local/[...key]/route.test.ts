import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET, PUT } from "./route";

vi.mock("server-only", () => ({}));

const KEY = "interviews/a1/s1/r1/video.webm";
const ctx = (key = KEY) => ({ params: Promise.resolve({ key: key.split("/") }) });
const get = (range?: string) => GET(new Request("http://localhost/x", { headers: range ? { range } : {} }), ctx());

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "replay-route-"));
  vi.stubEnv("RECRUITAI_DATA_DIR", dir);
});
afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(dir, { recursive: true });
});

describe("local video files", () => {
  it("stores a piece and serves the part that a player asks for", async () => {
    const put = await PUT(new Request("http://localhost/x", { method: "PUT", body: new Uint8Array([0, 1, 2, 3, 4]) }), ctx());
    expect(put.status).toBe(200);

    const whole = await get();
    expect(whole.status).toBe(200);
    expect(whole.headers.get("content-type")).toBe("video/webm");
    expect(whole.headers.get("accept-ranges")).toBe("bytes");

    const part = await get("bytes=1-2");
    expect(part.status).toBe(206);
    expect(part.headers.get("content-range")).toBe("bytes 1-2/5");
    expect([...new Uint8Array(await part.arrayBuffer())]).toEqual([1, 2]);

    expect([...new Uint8Array(await (await get("bytes=3-")).arrayBuffer())]).toEqual([3, 4]);
    expect((await get("bytes=9-")).status).toBe(416);
  });

  it("does not exist in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    expect((await get()).status).toBe(404);
    expect((await PUT(new Request("http://localhost/x", { method: "PUT", body: "x" }), ctx())).status).toBe(404);
  });

  it("answers 404 for an unknown or unsafe path", async () => {
    expect((await get()).status).toBe(404);
    expect((await GET(new Request("http://localhost/x"), ctx("interviews/../store.json"))).status).toBe(404);
  });
});
