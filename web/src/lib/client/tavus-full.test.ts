import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { EngineHandlers } from "@/lib/client/engine";
import { TavusFullEngine } from "@/lib/client/tavus-full";

const daily = vi.hoisted(() => ({ createCallObject: vi.fn() }));
vi.mock("@daily-co/daily-js", () => ({ default: daily }));

const track = (id: string, kind = "audio") => ({ id, kind, stop: vi.fn() });
class FakeStream {
  constructor(readonly tracks: ReturnType<typeof track>[] = []) {}
  addTrack = (t: ReturnType<typeof track>) => void this.tracks.push(t);
  getTracks = () => this.tracks;
  getAudioTracks = () => this.tracks.filter((t) => t.kind === "audio");
}

let events: Record<string, (...args: unknown[]) => void>;
let remoteAudio: ReturnType<typeof track>;
const call = {
  join: vi.fn(async () => {}), leave: vi.fn(async () => {}), destroy: vi.fn(),
  setLocalAudio: vi.fn(), sendAppMessage: vi.fn(),
  on: (event: string, handler: (...args: unknown[]) => void) => void (events[event] = handler),
  participants: () => ({
    a: { session_id: "a", tracks: { video: { persistentTrack: track("v", "video") }, audio: { persistentTrack: remoteAudio } } },
  }),
};

beforeEach(() => {
  events = {};
  remoteAudio = track("voice-1");
  daily.createCallObject.mockReset().mockReturnValue(call);
  call.leave.mockClear();
  vi.stubGlobal("MediaStream", FakeStream);
  vi.stubGlobal("fetch", async () => Response.json({}));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const appMessage = (data: unknown) => events["app-message"]({ data });

const info = {
  provider: "tavus" as const, mode: "full" as const, conversation_id: "c", conversation_url: "https://x",
  face_id: "f", max_call_duration: 600,
};
const newEngine = () => {
  const onVoiceStream = vi.fn((stream: MediaStream) => void stream);
  const handlers = {
    onVoiceStream, onVideo: vi.fn(), onEnded: vi.fn(), onError: vi.fn(),
    onAgentSpeaking: vi.fn(), onCandidateSpeaking: vi.fn(), onCaption: vi.fn(), onTurn: vi.fn(),
  } as unknown as EngineHandlers;
  const video = { play: async () => {}, srcObject: null } as unknown as HTMLVideoElement;
  return { engine: new TavusFullEngine("tok", handlers, video), onVoiceStream };
};

it("uses the waiting room's microphone, then stops it at the end of the call", async () => {
  const mic = track("mic");
  const { engine } = newEngine();
  await engine.connect(info, { micStream: new FakeStream([mic]) as unknown as MediaStream });
  expect(daily.createCallObject).toHaveBeenCalledWith(expect.objectContaining({ audioSource: mic }));
  expect(mic.stop).not.toHaveBeenCalled();
  engine.close();
  await vi.waitFor(() => expect(mic.stop).toHaveBeenCalled());
});

it("opens the microphone itself when the waiting room gave none", async () => {
  await newEngine().engine.connect(info);
  expect(daily.createCallObject).toHaveBeenCalledWith(expect.objectContaining({ audioSource: true }));
});

it("shares the interviewer's voice once for each track", async () => {
  const { engine, onVoiceStream } = newEngine();
  await engine.connect(info);
  events["track-started"]();
  events["participant-updated"]();
  expect(onVoiceStream).toHaveBeenCalledTimes(1);
  remoteAudio = track("voice-2");
  events["participant-updated"]();
  expect(onVoiceStream).toHaveBeenCalledTimes(2);
  expect(onVoiceStream.mock.calls[1][0].getAudioTracks()).toEqual([remoteAudio]);
});

it("keeps the call open until the goodbye has finished speaking", async () => {
  vi.useFakeTimers();
  const { engine } = newEngine();
  await engine.connect(info);
  appMessage({
    event_type: "conversation.started_speaking",
    properties: { role: "pal" },
  });
  appMessage({
    event_type: "conversation.tool_call",
    properties: { name: "end_call", tool_call_id: "t1" },
  });
  await Promise.resolve();
  await vi.advanceTimersByTimeAsync(900);
  expect(call.leave).not.toHaveBeenCalled();
  expect(call.sendAppMessage).not.toHaveBeenCalled();

  appMessage({
    event_type: "conversation.utterance",
    properties: { role: "replica", speech: "Merci pour cet échange, au revoir." },
  });
  await vi.advanceTimersByTimeAsync(1_000);
  expect(call.leave).not.toHaveBeenCalled();
  expect(call.sendAppMessage).not.toHaveBeenCalled();

  appMessage({
    event_type: "conversation.stopped_speaking",
    properties: { role: "pal" },
  });
  await vi.advanceTimersByTimeAsync(300);
  expect(call.leave).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(300);
  expect(call.sendAppMessage).toHaveBeenCalledWith(
    expect.objectContaining({
      event_type: "conversation.tool_result",
      properties: expect.objectContaining({ tool_call_id: "t1" }),
    }),
  );
  await vi.waitFor(() => expect(call.leave).toHaveBeenCalled());
});
