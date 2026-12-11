import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/env", () => ({
  env: {
    tavusExperimental: () => true,
    tavusApiKey: () => "test-key",
  },
}));

import { resolveAgencyVisioRuntime } from "@/lib/interview/runtime";
import type { InterviewerSettings } from "@/lib/db/types";

const base: InterviewerSettings = {
  persona_name: "Mateo",
  voice: "Aoede",
  video_enabled: true,
  avatar_id: "rbb3d627a705",
  avatar_name: "Mateo",
  avatar_preview_url: null,
};

describe("resolveAgencyVisioRuntime", () => {
  it("uses the face from Réglages for Tavus Full", () => {
    const runtime = resolveAgencyVisioRuntime(base);
    expect(runtime.useTavusFull).toBe(true);
    expect(runtime.faceId).toBe("rbb3d627a705");
    expect(runtime.persona).toBe("Mateo");
  });

  it("falls back to the default agency face when video is on but avatar is missing", () => {
    const runtime = resolveAgencyVisioRuntime({
      ...base,
      avatar_id: null,
      avatar_name: null,
      persona_name: "Camille",
    });
    expect(runtime.useTavusFull).toBe(true);
    expect(runtime.faceId).toBeTruthy();
    expect(runtime.persona).toBe("Camille");
  });

  it("does not force Tavus when video is disabled", () => {
    const runtime = resolveAgencyVisioRuntime({ ...base, video_enabled: false });
    expect(runtime.useTavusFull).toBe(false);
    expect(runtime.videoRequested).toBe(false);
  });
});

