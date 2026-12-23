import {
  ALL_FORMATS, BufferSource, BufferTarget, Conversion, Input, Mp4OutputFormat, Output, WebMOutputFormat,
} from "mediabunny";
import type { RecordingMime } from "@/lib/db/types";

const indexOf = (key: string) => Number(key.slice(key.lastIndexOf("/") + 1));

/** Pieces that can be joined, in order. Nothing after a missing piece can be decoded. */
export function contiguousPieces(keys: string[]): { keys: string[]; gap: boolean } {
  const sorted = [...keys].sort((a, b) => indexOf(a) - indexOf(b));
  const missing = sorted.findIndex((key, i) => indexOf(key) !== i + 1);
  return missing < 0 ? { keys: sorted, gap: false } : { keys: sorted.slice(0, missing), gap: true };
}

/** Joins the pieces into one file with a duration and an index, without encoding again. */
export async function assembleVideo(
  pieces: Uint8Array[],
  mime: RecordingMime,
): Promise<{ bytes: Uint8Array; durationSeconds: number }> {
  const input = new Input({ source: new BufferSource(Buffer.concat(pieces)), formats: ALL_FORMATS });
  const target = new BufferTarget();
  const format = mime === "video/mp4" ? new Mp4OutputFormat({ fastStart: "in-memory" }) : new WebMOutputFormat();
  const conversion = await Conversion.init({ input, output: new Output({ format, target }) });
  if (!conversion.isValid) throw new Error("The recorded pieces cannot be assembled");
  await conversion.execute();
  if (!target.buffer) throw new Error("The assembled video is empty");

  const bytes = new Uint8Array(target.buffer);
  const result = new Input({ source: new BufferSource(bytes), formats: ALL_FORMATS });
  return { bytes, durationSeconds: await result.computeDuration() };
}
