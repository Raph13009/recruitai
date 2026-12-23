import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PieceUploader } from "@/lib/client/piece-uploader";

const URLS = ["u1", "u2", "u3"];
const piece = (text: string) => new Blob([text]);

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("PieceUploader", () => {
  it("sends the pieces in order, one at a time", async () => {
    const sent: string[] = [];
    let running = 0;
    const uploader = new PieceUploader(URLS, "video/webm", async (url) => {
      expect(++running).toBe(1);
      await new Promise((r) => setTimeout(r, 100));
      running--;
      sent.push(url);
    });
    ["a", "b", "c"].forEach((t) => uploader.add(piece(t)));
    const settled = uploader.settle(10_000);
    await vi.runAllTimersAsync();
    expect(await settled).toEqual({ complete: true });
    expect(sent).toEqual(URLS);
  });

  it("tries a failed piece again three times", async () => {
    let calls = 0;
    const uploader = new PieceUploader(URLS, "video/webm", async () => {
      if (++calls < 4) throw new Error("réseau");
    });
    uploader.add(piece("a"));
    const settled = uploader.settle(60_000);
    await vi.runAllTimersAsync();
    expect(await settled).toEqual({ complete: true });
    expect(calls).toBe(4);
  });

  it("goes on after a lost piece and says that the video is incomplete", async () => {
    const calls: string[] = [];
    const uploader = new PieceUploader(URLS, "video/webm", async (url) => {
      calls.push(url);
      if (url === "u1") throw new Error("réseau");
    });
    uploader.add(piece("a"));
    uploader.add(piece("b"));
    const settled = uploader.settle(60_000);
    await vi.runAllTimersAsync();
    expect(await settled).toEqual({ complete: false });
    expect(calls).toEqual(["u1", "u1", "u1", "u1", "u2"]);
  });

  it("does not wait longer than its limit", async () => {
    const uploader = new PieceUploader(URLS, "video/webm", () => new Promise(() => {}));
    uploader.add(piece("a"));
    const settled = uploader.settle(30_000);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(await settled).toEqual({ complete: false });
  });

  it("is incomplete when there are more pieces than links", async () => {
    const put = vi.fn(async () => {});
    const uploader = new PieceUploader(["u1"], "video/webm", put);
    uploader.add(piece("a"));
    uploader.add(piece("b"));
    expect(await uploader.settle(1_000)).toEqual({ complete: false });
    expect(put).toHaveBeenCalledTimes(1);
  });

  it("puts the piece with the content type that the link expects", async () => {
    const fetch = vi.fn(async () => new Response(null, { status: 200 }));
    vi.stubGlobal("fetch", fetch);
    const uploader = new PieceUploader(URLS, "video/mp4");
    uploader.add(piece("a"));
    expect(await uploader.settle(1_000)).toEqual({ complete: true });
    expect(fetch).toHaveBeenCalledWith("u1", expect.objectContaining({
      method: "PUT", headers: { "Content-Type": "video/mp4" },
    }));
  });

  it("treats a refused upload as a failure", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 403 })));
    const uploader = new PieceUploader(URLS, "video/mp4");
    uploader.add(piece("a"));
    const settled = uploader.settle(60_000);
    await vi.runAllTimersAsync();
    expect(await settled).toEqual({ complete: false });
  });
});
