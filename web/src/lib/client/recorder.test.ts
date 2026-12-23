import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { InterviewRecorder, pickRecordingType } from "@/lib/client/recorder";

const H264 = "video/mp4;codecs=avc1.42E01E,mp4a.40.2";

describe("pickRecordingType", () => {
  it("prefers what every browser can play", () => {
    const pick = (...supported: string[]) => pickRecordingType((t) => supported.includes(t));
    expect(pick("video/mp4", "video/webm", "video/webm;codecs=vp8,opus", H264)).toBe(H264);
    expect(pick("video/mp4", "video/webm", "video/webm;codecs=vp8,opus")).toBe("video/webm;codecs=vp8,opus");
    expect(pick("video/mp4", "video/webm")).toBe("video/webm");
    expect(pick("video/mp4")).toBe("video/mp4");
    expect(pick()).toBeNull();
  });
});

class FakeNode {
  gain = { value: 1 };
  outputs: FakeNode[] = [];
  constructor(readonly source?: FakeStream) {}
  connect(to: FakeNode) {
    this.outputs.push(to);
    return to;
  }
  disconnect() {
    this.outputs = [];
  }
}
class FakeTrack {
  stop = vi.fn();
  constructor(readonly kind: "audio" | "video") {}
}
class FakeStream {
  constructor(readonly tracks: FakeTrack[] = []) {}
  getTracks = () => this.tracks;
  getAudioTracks = () => this.tracks.filter((t) => t.kind === "audio");
  getVideoTracks = () => this.tracks.filter((t) => t.kind === "video");
}
class FakeContext {
  static last: FakeContext;
  state = "running";
  sources: FakeNode[] = [];
  mix = Object.assign(new FakeNode(), { stream: new FakeStream([new FakeTrack("audio")]) });
  close = vi.fn(async () => {});
  constructor() {
    FakeContext.last = this;
  }
  createMediaStreamDestination = () => this.mix;
  createGain = () => new FakeNode();
  createMediaStreamSource = (stream: FakeStream) => {
    const node = new FakeNode(stream);
    this.sources.push(node);
    return node;
  };
}
class FakeMediaRecorder {
  static last: FakeMediaRecorder;
  static isTypeSupported = (type: string) => type === "video/webm";
  state = "inactive";
  onstart?: () => void;
  onstop?: () => void;
  onerror?: () => void;
  ondataavailable?: (e: { data: Blob }) => void;
  constructor(readonly stream: FakeStream, readonly options: { mimeType: string }) {
    FakeMediaRecorder.last = this;
  }
  start() {
    this.state = "recording";
    this.onstart?.();
  }
  emit(size = 1) {
    this.ondataavailable?.({ data: new Blob(["x".repeat(size)]) });
  }
  stop() {
    this.state = "inactive";
    this.emit();
    this.onstop?.();
  }
}

type Call = { url: string; body: Record<string, unknown> };
let posts: Call[];
let puts: string[];
let refuse: boolean;
let page: EventTarget;
const sendBeacon = vi.fn((url: string, body: Blob) => Boolean(url && body));

beforeEach(() => {
  posts = [];
  puts = [];
  refuse = false;
  page = Object.assign(new EventTarget(), { AudioContext: FakeContext });
  sendBeacon.mockClear();
  vi.stubGlobal("window", page);
  vi.stubGlobal("navigator", { sendBeacon });
  vi.stubGlobal("MediaRecorder", FakeMediaRecorder);
  vi.stubGlobal("MediaStream", FakeStream);
  vi.stubGlobal("fetch", async (url: string, init: { method: string; body: string }) => {
    if (init.method === "PUT") {
      puts.push(url);
      return new Response(null, { status: 200 });
    }
    posts.push({ url, body: JSON.parse(init.body) });
    if (refuse) return Response.json({ error: "Enregistrement non accepté." }, { status: 403 });
    return Response.json({
      recording_id: "r1", urls: Array.from({ length: 120 }, (_, i) => `piece-${i + 1}`),
      server_now: new Date(Date.now() + 3_600_000).toISOString(),
    });
  });
});
afterEach(() => vi.unstubAllGlobals());

const devices = () => ({
  camera: new FakeStream([new FakeTrack("video")]),
  mic: new FakeStream([new FakeTrack("audio")]),
});
const start = (d = devices()) =>
  InterviewRecorder.start({ token: "tok", ...d } as unknown as Parameters<typeof InterviewRecorder.start>[0]);
const finishCalls = () => posts.filter((p) => p.url.endsWith("/recording/r1/finish"));
/** Gain between a source and the mixed sound. */
const gainOf = (source: FakeNode) => source.outputs[0].gain.value;

describe("InterviewRecorder", () => {
  it("records the camera with the mixed sound and uploads the pieces", async () => {
    const d = devices();
    const recorder = (await start(d))!;
    expect(posts[0]).toEqual({ url: "/api/sessions/tok/recording", body: { mime_type: "video/webm" } });
    const recorded = FakeMediaRecorder.last.stream;
    expect(recorded.getVideoTracks()).toEqual(d.camera.getVideoTracks());
    expect(recorded.getAudioTracks()).toEqual(FakeContext.last.mix.stream.getAudioTracks());
    FakeMediaRecorder.last.emit();
    await recorder.finish(1_000);
    expect(puts).toEqual(["piece-1", "piece-2"]);
    expect(finishCalls().map((c) => c.body)).toEqual([{ incomplete: false }]);
    expect(d.mic.tracks[0].stop).toHaveBeenCalled();
    expect(d.camera.tracks[0].stop).not.toHaveBeenCalled();
  });

  it("gives the start time on the server's clock", async () => {
    await start();
    await vi.waitFor(() => expect(posts).toHaveLength(2));
    expect(posts[1].url).toBe("/api/sessions/tok/recording/r1/begin");
    const ahead = Date.parse(posts[1].body.started_at as string) - Date.now();
    expect(Math.abs(ahead - 3_600_000)).toBeLessThan(1_000);
  });

  it("mutes the microphone but not the interviewer", async () => {
    const recorder = (await start())!;
    recorder.addVoice(new FakeStream([new FakeTrack("audio")]) as unknown as MediaStream);
    recorder.setMicMuted(true);
    const [mic, voice] = FakeContext.last.sources;
    expect(gainOf(mic)).toBe(0);
    expect(gainOf(voice)).toBe(1);
    recorder.setMicMuted(false);
    expect(gainOf(mic)).toBe(1);
  });

  it("replaces the interviewer's voice and ignores a stream without sound", async () => {
    const recorder = (await start())!;
    const voice = () => new FakeStream([new FakeTrack("audio")]) as unknown as MediaStream;
    recorder.addVoice(voice());
    recorder.addVoice(new FakeStream() as unknown as MediaStream);
    recorder.addVoice(voice());
    const [, first, second] = FakeContext.last.sources;
    expect(FakeContext.last.sources).toHaveLength(3);
    expect(first.outputs).toEqual([]);
    expect(gainOf(second)).toBe(1);
  });

  it("stops after 120 pieces and says that the video is incomplete", async () => {
    const recorder = (await start())!;
    for (let i = 0; i < 120; i++) FakeMediaRecorder.last.emit();
    expect(FakeMediaRecorder.last.state).toBe("inactive");
    await recorder.finish(1_000);
    expect(puts).toHaveLength(120);
    expect(finishCalls().map((c) => c.body)).toEqual([{ incomplete: true }]);
  });

  it("closes the part once, even when finish is called twice", async () => {
    const recorder = (await start())!;
    await Promise.all([recorder.finish(1_000), recorder.finish(1_000)]);
    expect(finishCalls()).toHaveLength(1);
  });

  it("closes the part when the page goes away", async () => {
    await start();
    page.dispatchEvent(new Event("pagehide"));
    expect(sendBeacon).toHaveBeenCalledTimes(1);
    const [url, body] = sendBeacon.mock.calls[0];
    expect(url).toBe("/api/sessions/tok/recording/r1/finish");
    expect(JSON.parse(await body.text())).toEqual({ incomplete: true });
  });

  it("does not signal the page's end after a normal finish", async () => {
    const recorder = (await start())!;
    await recorder.finish(1_000);
    page.dispatchEvent(new Event("pagehide"));
    expect(sendBeacon).not.toHaveBeenCalled();
  });

  it("gives nothing when the server refuses, and releases the microphone", async () => {
    refuse = true;
    const d = devices();
    expect(await start(d)).toBeNull();
    expect(d.mic.tracks[0].stop).toHaveBeenCalled();
    expect(FakeContext.last.close).toHaveBeenCalled();
  });

  it("gives nothing when the browser cannot record", async () => {
    vi.stubGlobal("MediaRecorder", undefined);
    expect(await start()).toBeNull();
    expect(posts).toEqual([]);
  });
});
