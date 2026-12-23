import { beforeEach, describe, expect, it, vi } from "vitest";
import { AI_DISCLOSURE_TEMPLATE, recordingNote } from "@/lib/interview/prompt";
import { getDemoJobBrief, toJobBrief } from "@/lib/job";
import { assemblePromptPack } from "@/lib/prompt-packs/assemble";
import { PROMPT_PACKS, promptPackJobFacts } from "@/lib/prompt-packs/registry";

vi.mock("server-only", () => ({}));
const tavus = vi.hoisted(() => ({
  createConversation: vi.fn(async (body: { conversational_context: string }) => ({
    conversation_id: "c", conversation_url: body.conversational_context && "https://x",
  })),
  ensureRecruitAiPals: vi.fn(async (prompt: string) => ({ fullPalId: prompt && "p", echoPalId: "e" })),
}));
vi.mock("@/lib/tavus/client", () => ({ createConversation: tavus.createConversation, endConversation: vi.fn() }));
vi.mock("@/lib/tavus/pals", () => ({ ensureRecruitAiPals: tavus.ensureRecruitAiPals }));
vi.mock("@/lib/tavus/faces", () => ({
  listAgencyTavusFaces: async () => [{ id: "f" }], listSelectableTavusFaces: async () => [{ id: "f" }],
  defaultAgencyTavusFaceId: () => "f", defaultLabTavusFaceId: () => "f",
}));

describe("recordingNote", () => {
  it("says what the candidate chose, before any other statement", () => {
    expect(recordingNote(true)).toMatch(/est enregistrée avec l'accord/);
    expect(recordingNote(false)).toMatch(/n'est pas enregistrée/);
    for (const recorded of [true, false]) expect(recordingNote(recorded)).toMatch(/priorité sur toute autre/);
  });
});

describe("Tavus prompt", () => {
  beforeEach(() => {
    vi.stubEnv("TAVUS_API_KEY", "test");
    tavus.createConversation.mockClear();
    tavus.ensureRecruitAiPals.mockClear();
  });
  const start = async (job: ReturnType<typeof getDemoJobBrief>, recorded: boolean) => {
    const { createTavusInterviewSession } = await import("@/lib/tavus/session");
    await createTavusInterviewSession({ mode: "full", job, persona: "Audrey", recorded });
    return {
      context: tavus.createConversation.mock.calls[0][0].conversational_context,
      pal: tavus.ensureRecruitAiPals.mock.calls[0][0],
    };
  };
  const denies = "Aucun enregistrement vidéo n'existe.";
  const pack = toJobBrief({
    ...promptPackJobFacts(PROMPT_PACKS[0], "Fideliance"),
    prompt_overrides: { v: 1, sections: { job_context: `${denies} `.repeat(300) } },
  });

  it.each([["pack with an override that denies recording", pack], ["built-in prompt", getDemoJobBrief()]])(
    "ends with the note and the hang-up rule: %s",
    async (_, job) => {
      const { context, pal } = await start(job, true);
      const note = context.lastIndexOf(recordingNote(true).trim());
      expect(note).toBeGreaterThan(context.lastIndexOf(denies));
      expect(context.lastIndexOf("## Raccrochage obligatoire")).toBeGreaterThan(note);
      expect(context.trimEnd().endsWith("Ne repose aucune question après l'au revoir.")).toBe(true);
      expect(context.length).toBeLessThanOrEqual(8_000);
      // All interviews share the PAL: a note there can reach another candidate.
      expect(pal).not.toContain(recordingNote(true).trim());
    },
  );

  it("says that nothing is recorded after a refusal", async () => {
    expect((await start(pack, false)).context).toContain(recordingNote(false).trim());
  });
});

it("promises nothing that the recording contradicts", () => {
  expect(AI_DISCLOSURE_TEMPLATE).not.toContain("jamais l'audio ni la vidéo");
  expect(AI_DISCLOSURE_TEMPLATE).toContain("La vidéo n'est enregistrée que si vous l'acceptez.");
  expect(assemblePromptPack(PROMPT_PACKS[0].id, "Audrey")?.text).not.toMatch(/pas d.enregistrement/i);
});
