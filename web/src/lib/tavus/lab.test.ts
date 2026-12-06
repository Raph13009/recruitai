import { describe, expect, it } from "vitest";
import { deriveLabEngine, parseLabPreference } from "@/lib/tavus/lab";

describe("deriveLabEngine", () => {
  it("maps picker choices to stacks", () => {
    expect(deriveLabEngine({ voiceProvider: "openai", avatarProvider: "liveavatar" })).toBe("openai_liveavatar");
    expect(deriveLabEngine({ voiceProvider: "elevenlabs", avatarProvider: "liveavatar" })).toBe(
      "elevenlabs_liveavatar",
    );
    expect(deriveLabEngine({ voiceProvider: "elevenlabs", avatarProvider: "tavus" })).toBe("elevenlabs_tavus_echo");
    expect(deriveLabEngine({ voiceProvider: "gemini", avatarProvider: "liveavatar" })).toBe("gemini_liveavatar");
    expect(deriveLabEngine({ voiceProvider: "openai", avatarProvider: "tavus" })).toBe("openai_tavus_echo");
    expect(deriveLabEngine({ voiceProvider: "tavus", avatarProvider: "tavus" })).toBe("tavus_full");
  });
});

describe("parseLabPreference", () => {
  it("accepts a fresh lab cookie payload", () => {
    const pref = parseLabPreference(
      JSON.stringify({
        engine: "tavus_full",
        voiceProvider: "tavus",
        voiceId: null,
        avatarProvider: "tavus",
        avatarId: "r4b03c679d42",
        faceId: "r4b03c679d42",
        at: new Date().toISOString(),
      }),
    );
    expect(pref).toMatchObject({
      engine: "tavus_full",
      voiceProvider: "tavus",
      avatarProvider: "tavus",
      avatarId: "r4b03c679d42",
    });
  });

  it("upgrades legacy engine-only cookies", () => {
    const pref = parseLabPreference(
      JSON.stringify({
        engine: "openai_tavus_echo",
        faceId: "r8fbdfb197a8",
        at: new Date().toISOString(),
      }),
    );
    expect(pref).toMatchObject({
      engine: "openai_tavus_echo",
      voiceProvider: "openai",
      avatarProvider: "tavus",
      avatarId: "r8fbdfb197a8",
    });
  });

  it("rejects unknown engines and stale cookies", () => {
    expect(parseLabPreference(JSON.stringify({ engine: "nope", at: new Date().toISOString() }))).toBeNull();
    expect(
      parseLabPreference(
        JSON.stringify({
          engine: "tavus_full",
          faceId: "r4b03c679d42",
          at: "2020-01-01T00:00:00.000Z",
        }),
      ),
    ).toBeNull();
  });
});
