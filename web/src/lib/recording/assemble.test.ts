import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { assembleVideo, contiguousPieces } from "@/lib/recording/assemble";

const FIXTURES = path.join(__dirname, "fixtures");

/** One second pieces of Chrome's simulated camera. */
const load = (kind: "mp4" | "webm", count: number) =>
  readdirSync(path.join(FIXTURES, kind)).sort().slice(0, count)
    .map((name) => new Uint8Array(readFileSync(path.join(FIXTURES, kind, name))));

describe("assembleVideo", () => {
  it.each(["mp4", "webm"] as const)("gives %s a duration", async (kind) => {
    const { bytes, durationSeconds } = await assembleVideo(load(kind, 6), `video/${kind}`);
    expect(durationSeconds).toBeGreaterThan(5.5);
    expect(durationSeconds).toBeLessThan(6.5);
    expect(bytes.length).toBeGreaterThan(100_000);
  });

  it("puts the MP4 index before the images, so that playback starts at once", async () => {
    const text = Buffer.from((await assembleVideo(load("mp4", 6), "video/mp4")).bytes).toString("latin1");
    expect(text.indexOf("moov")).toBeGreaterThan(0);
    expect(text.indexOf("moov")).toBeLessThan(text.indexOf("mdat"));
  });

  it("keeps a playable start when the end is missing", async () => {
    expect((await assembleVideo(load("webm", 3), "video/webm")).durationSeconds).toBeGreaterThan(2.5);
  });

  it("rejects pieces that hold no video", async () => {
    await expect(assembleVideo([new Uint8Array([1, 2, 3])], "video/webm")).rejects.toThrow();
  });
});

describe("contiguousPieces", () => {
  it("stops at the first missing piece", () => {
    expect(contiguousPieces(["p/0003", "p/0001", "p/0002", "p/0005"]))
      .toEqual({ keys: ["p/0001", "p/0002", "p/0003"], gap: true });
    expect(contiguousPieces(["p/0002"])).toEqual({ keys: [], gap: true });
  });

  it("sees no gap in a full sequence", () => {
    expect(contiguousPieces(["p/0002", "p/0001"])).toEqual({ keys: ["p/0001", "p/0002"], gap: false });
    expect(contiguousPieces([])).toEqual({ keys: [], gap: false });
  });
});
