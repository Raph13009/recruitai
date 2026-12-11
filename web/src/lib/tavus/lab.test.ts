import { describe, expect, it } from "vitest";
import { deriveLabEngine, parseLabPreference } from "@/lib/tavus/lab";

describe("deriveLabEngine", () => {
  it("maps prompt mode to Pipecat engines", () => {
    expect(deriveLabEngine({ promptMode: "reference" })).toBe("pipecat_reference");
    expect(deriveLabEngine({ promptMode: "recruitai-v1" })).toBe("pipecat_recruitai_v1");
  });
});

describe("parseLabPreference", () => {
  it("accepts a fresh Pipecat lab cookie", () => {
    const pref = parseLabPreference(
      JSON.stringify({
        engine: "pipecat_recruitai_v1",
        voiceProvider: "openai",
        voiceId: "marin",
        avatarProvider: "none",
        avatarId: null,
        faceId: null,
        at: new Date().toISOString(),
      }),
    );
    expect(pref).toMatchObject({
      engine: "pipecat_recruitai_v1",
      sttProvider: "openai",
      voiceProvider: "openai",
      voiceId: "marin",
      avatarProvider: "none",
      faceId: null,
    });
  });

  it("keeps Tavus Audrey / Thomas faceId", () => {
    const pref = parseLabPreference(
      JSON.stringify({
        engine: "pipecat_recruitai_v1",
        voiceProvider: "openai",
        voiceId: "marin",
        avatarProvider: "tavus",
        faceId: "rff4f230c435",
        at: new Date().toISOString(),
      }),
    );
    expect(pref).toMatchObject({
      avatarProvider: "tavus",
      faceId: "rff4f230c435",
    });
  });

  it("defaults unknown Tavus face to Audrey", () => {
    const pref = parseLabPreference(
      JSON.stringify({
        engine: "pipecat_recruitai_v1",
        voiceProvider: "openai",
        voiceId: "marin",
        avatarProvider: "tavus",
        faceId: "unknown-face",
        at: new Date().toISOString(),
      }),
    );
    expect(pref).toMatchObject({
      avatarProvider: "tavus",
      faceId: "r8fbdfb197a8",
    });
  });

  it("keeps Deepgram STT when set", () => {
    const pref = parseLabPreference(
      JSON.stringify({
        engine: "pipecat_reference",
        sttProvider: "deepgram",
        voiceProvider: "openai",
        voiceId: "ash",
        avatarProvider: "none",
        at: new Date().toISOString(),
      }),
    );
    expect(pref).toMatchObject({
      engine: "pipecat_reference",
      sttProvider: "deepgram",
      voiceId: "ash",
    });
  });

  it("forces audio-only and remaps legacy stacks to Pipecat", () => {
    const pref = parseLabPreference(
      JSON.stringify({
        engine: "openai_liveavatar",
        voiceProvider: "openai",
        voiceId: "coral",
        avatarProvider: "liveavatar",
        avatarId: "wayne",
        at: new Date().toISOString(),
      }),
    );
    expect(pref).toMatchObject({
      engine: "pipecat_recruitai_v1",
      sttProvider: "openai",
      voiceProvider: "openai",
      avatarProvider: "none",
      avatarId: null,
      faceId: null,
    });
    expect(pref?.voiceId).toBeTruthy();
  });

  it("keeps ElevenLabs Raphael", () => {
    const pref = parseLabPreference(
      JSON.stringify({
        engine: "pipecat_reference",
        voiceProvider: "elevenlabs",
        voiceId: "hM0Wfdna4EFyU9JwdQCc",
        avatarProvider: "none",
        at: new Date().toISOString(),
      }),
    );
    expect(pref).toMatchObject({
      engine: "pipecat_reference",
      voiceProvider: "elevenlabs",
      voiceId: "hM0Wfdna4EFyU9JwdQCc",
    });
  });

  it("rejects stale cookies", () => {
    expect(
      parseLabPreference(
        JSON.stringify({
          engine: "pipecat_reference",
          voiceId: "marin",
          at: "2020-01-01T00:00:00.000Z",
        }),
      ),
    ).toBeNull();
  });
});
