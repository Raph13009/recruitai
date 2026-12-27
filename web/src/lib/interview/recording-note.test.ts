import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CandidateIdentity } from "@/lib/interview/greeting";
import { emptyMemory, type CandidateMemory } from "@/lib/interview/memory";
import { AI_DISCLOSURE_TEMPLATE, recordingNote } from "@/lib/interview/prompt";
import { resolveSystemInstruction } from "@/lib/interview/system-instruction";
import { getDemoJobBrief, toJobBrief } from "@/lib/job";
import { assemblePromptPack } from "@/lib/prompt-packs/assemble";
import { PROMPT_PACKS, promptPackJobFacts } from "@/lib/prompt-packs/registry";

vi.mock("server-only", () => ({}));
const tavus = vi.hoisted(() => ({
  createConversation: vi.fn(async (body: { conversational_context: string; custom_greeting?: string; policy?: string }) => ({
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

const DUPONT: CandidateIdentity = { civility: "monsieur", first_name: "Paul", last_name: "DUPONT" };

describe("recordingNote", () => {
  it("says what the candidate chose, before any other statement", () => {
    expect(recordingNote(true)).toMatch(/est enregistrée avec l'accord/);
    expect(recordingNote(false)).toMatch(/n'est pas enregistrée/);
    for (const recorded of [true, false]) expect(recordingNote(recorded)).toMatch(/priorité sur toute autre/);
  });

  it("answers truthfully when the candidate asks about an evaluation", () => {
    for (const recorded of [true, false]) {
      expect(recordingNote(recorded)).toMatch(/appréciation par critère du poste, sans note globale ni décision automatique/);
    }
  });
});

it("tells the candidate about the speech measures, before the call and on request", () => {
  const measures = /débit, la longueur des réponses, les hésitations et le temps de réflexion.*aucun critère/;
  const brief = readFileSync(path.join(__dirname, "../../components/interview/brief.tsx"), "utf8");
  expect(brief).toMatch(measures);
  expect(brief).toContain('href="/confidentialite"');
  for (const recorded of [true, false]) expect(recordingNote(recorded)).toMatch(measures);
});

it("never says on the site that nothing is appreciated", () => {
  const files = [
    "app/page.tsx", "components/site/landing/hero.tsx", "../seo/fiche-client.json",
    "../seo/pages/entretien-video-ia-recrutement.md", "../seo/pages/logiciel-entretien-ia.md",
  ];
  for (const file of files) {
    expect(readFileSync(path.join(__dirname, "../..", file), "utf8"), file).not.toMatch(/(?:0|aucune|sans) note(?! globale)|ne note pas/i);
  }
});

describe("Tavus prompt", () => {
  beforeEach(() => {
    vi.stubEnv("TAVUS_API_KEY", "test");
    tavus.createConversation.mockClear();
    tavus.ensureRecruitAiPals.mockClear();
  });
  const start = async (
    job: ReturnType<typeof getDemoJobBrief>, recorded: boolean,
    more: { candidate?: CandidateIdentity; resume?: CandidateMemory; persona?: string } = {},
  ) => {
    const { createTavusInterviewSession } = await import("@/lib/tavus/session");
    await createTavusInterviewSession({ mode: "full", job, persona: "Audrey", recorded, ...more });
    const body = tavus.createConversation.mock.lastCall![0];
    return {
      context: body.conversational_context, greeting: body.custom_greeting,
      pal: tavus.ensureRecruitAiPals.mock.lastCall![0],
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
      const { context } = await start(job, true);
      const note = context.lastIndexOf(recordingNote(true).trim());
      expect(note).toBeGreaterThan(context.lastIndexOf(denies));
      expect(context.lastIndexOf("## Raccrochage obligatoire")).toBeGreaterThan(note);
      expect(context.trimEnd().endsWith("Ne repose aucune question après l'au revoir.")).toBe(true);
    },
  );

  it("sends the whole pack, down to its last section", async () => {
    const job = toJobBrief(promptPackJobFacts(PROMPT_PACKS[0], "Fideliance"));
    const { context } = await start(job, true);
    expect(context).toContain(resolveSystemInstruction(job, "Audrey"));
    for (const section of ["scenarios", "closing", "opening"]) expect(context).toContain(`] ${section}`);
  });

  it("never changes the profile that all calls share", async () => {
    const first = await start(pack, true, { candidate: DUPONT });
    const second = await start(getDemoJobBrief(), false, { persona: "Thomas" });
    expect(second.pal).toBe(first.pal);
    expect(first.pal).not.toMatch(/Dupont|Audrey|Fideliance|enregistr/);
  });

  it("greets the candidate by name, once", async () => {
    const { greeting, context } = await start(pack, true, { candidate: DUPONT });
    expect(greeting).toMatch(/^Bonjour Paul\. Je suis Audrey, une intelligence artificielle/);
    expect(greeting).toMatch(/\?$/);
    expect(greeting).not.toMatch(/adresse/);
    expect(context).toContain("appelle la personne par son prénom : « Paul »");
    expect(context).toContain("Ne la répète pas");
  });

  it("apologises instead of starting over after a cut", async () => {
    const { greeting } = await start(pack, true, { candidate: DUPONT, resume: emptyMemory() });
    expect(greeting).toBe(
      "Paul, je vous prie de nous excuser pour cette interruption. Pouvons-nous reprendre notre entretien ?",
    );
  });

  it("asks for the EU policy, which stops emotion recognition", async () => {
    await start(pack, false);
    expect(tavus.createConversation.mock.calls[0][0].policy).toBe("eu");
  });

  it("says that nothing is recorded after a refusal", async () => {
    expect((await start(pack, false)).context).toContain(recordingNote(false).trim());
  });
});

it("promises nothing that the recording contradicts", () => {
  expect(AI_DISCLOSURE_TEMPLATE).not.toContain("jamais l'audio ni la vidéo");
  expect(AI_DISCLOSURE_TEMPLATE).toContain("on vous demandera si vous acceptez que l'entretien soit enregistré pendant 60 jours");
  expect(assemblePromptPack(PROMPT_PACKS[0].id, "Audrey")?.text).not.toMatch(/pas d.enregistrement/i);
});

it("tells the candidate about the level per criterion, in new and in saved disclosures", () => {
  expect(AI_DISCLOSURE_TEMPLATE).not.toContain("ne note pas");
  const migration = path.join(__dirname, "../../../../supabase/migrations/20261224100000_interview_review.sql");
  const [before, after] = [...readFileSync(migration, "utf8").matchAll(/^ {5}'(.+)',?$/gm)].map((m) => m[1].replaceAll("''", "'"));
  expect(before).toContain("ne note pas");
  expect(AI_DISCLOSURE_TEMPLATE).toContain(after);
});
