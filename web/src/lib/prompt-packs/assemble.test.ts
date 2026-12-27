import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { assemblePromptPack } from "@/lib/prompt-packs/assemble";
import { resolveSystemInstruction } from "@/lib/interview/system-instruction";
import { getDemoJobBrief } from "@/lib/job";

describe("prompt packs", () => {
  it("assembles the Fideliance Collaborateur Comptable pack", () => {
    const packed = assemblePromptPack("fideliance_collaborateur_comptable", "Audrey");
    expect(packed?.packId).toBe("fideliance_collaborateur_comptable");
    expect(packed!.text.length).toBeGreaterThan(5_000);
    expect(packed!.text).toContain("job_context");
    expect(packed!.text).toContain("Fideliance");
    expect(packed!.openingLine).toMatch(/Audrey.*Fideliance.*collaborateur comptable/i);
  });

  it("resolves demo job sessions to the assembled pack", () => {
    const text = resolveSystemInstruction(getDemoJobBrief(), "Audrey");
    expect(text).toContain("RecruitAI V1");
    expect(text).toContain("Baulne");
  });

  it("accepts the hyphen alias id", () => {
    expect(assemblePromptPack("fideliance-comptable", "Camille")?.openingLine).toContain("Camille");
  });

  it("applies section overrides without dropping other pack sections", () => {
    const packed = assemblePromptPack("fideliance_collaborateur_comptable", "Audrey", {
      v: 1,
      sections: { job_context: "# Contexte custom\n\nSite : Testville." },
      opening_template: "Bonjour, je suis {persona} pour Testville.",
    });
    expect(packed!.text).toContain("Site : Testville.");
    expect(packed!.text).toContain("guardrails");
    expect(packed!.openingLine).toMatch(/Audrey.*Fideliance.*collaborateur comptable/i);
    expect(packed!.openingLine).not.toContain("Testville");
    expect(packed!.sections).toEqual([
      "guardrails",
      "identity",
      "personality",
      "interview_flow",
      "objectives",
      "job_context",
      "scenarios",
      "closing",
    ]);
  });

  it("does not send the notes meant for the people who maintain the pack", () => {
    expect(assemblePromptPack("fideliance_collaborateur_comptable")!.text).not.toMatch(/\*\*(Tests|Priorité) :\*\*/);
  });

  it("rejects unknown override keys and falls back to pack defaults", () => {
    const packed = assemblePromptPack("fideliance_collaborateur_comptable", "Audrey", {
      v: 1,
      sections: { job_context: "OVERRIDE_SHOULD_NOT_APPLY", hacker: "nope" },
    });
    expect(packed).not.toBeNull();
    expect(packed!.text).not.toContain("OVERRIDE_SHOULD_NOT_APPLY");
    expect(packed!.text).toContain("Fideliance");
  });
});

