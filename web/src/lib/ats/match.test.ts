import { describe, expect, it } from "vitest";
import { anonymousProfile, buildMatchPrompt, validateMatch } from "@/lib/ats/match";
import type { CvProfile } from "@/lib/db/ats/types";

const PROFILE: CvProfile = {
  experiences: [
    { title: "Comptable", company: "Cabinet Durand", period: "2020 – 2024", description: "Révision des comptes, déclarations « TVA » et l’aide aux clients." },
  ],
  education: [{ title: "DCG", school: null, year: "2019" }],
  skills: ["Excel", "R"],
  languages: ["Anglais"],
};
const SOURCE = { cv_id: "cv-1", job_updated_at: "2027-01-01T00:00:00.000Z" };
const point = (evidence: string, criterion = `Critère ${evidence}`) => ({ criterion, evidence });
const validate = (patch: object) =>
  validateMatch({ level: "strong", matches: [], to_check: [], ...patch }, PROFILE, SOURCE, new Date("2027-01-02T00:00:00Z"));

describe("validateMatch", () => {
  it("keeps the points that the CV proves, whatever the quotation marks and spaces", () => {
    const match = validate({ matches: [point("Révision  des comptes"), point('déclarations "TVA" et l\'aide'), point("R")] });
    expect(match).toMatchObject({ version: 1, level: "strong", ...SOURCE, generated_at: "2027-01-02T00:00:00.000Z" });
    expect(match.matches.map((m) => m.evidence)).toEqual(["Révision  des comptes", 'déclarations "TVA" et l\'aide', "R"]);
  });

  it.each([
    ["invented words", "Dix ans de direction financière"], ["changed words", "Révision de comptes"],
    ["part of a word", "évision des compt"], ["a few letters", "des"], ["nothing", " "],
    ["words taken from two fields", "Comptable Cabinet Durand"],
  ])("removes a forged proof: %s", (_, evidence) => {
    const match = validate({ matches: [point("Excel"), point("Révision des comptes"), point(evidence)] });
    expect(match.matches.map((m) => m.evidence)).toEqual(["Excel", "Révision des comptes"]);
  });

  it("gives no level without a proof", () => {
    expect(() => validate({ matches: [point("Expert-comptable diplômé")] })).toThrow();
    expect(() => validate({ level: "medium" })).toThrow();
    expect(validate({ level: "weak" })).toMatchObject({ level: "weak", matches: [] });
  });

  it("does not believe « strong » for a single proof, even repeated", () => {
    expect(validate({ matches: [point("Excel")] }).level).toBe("medium");
    expect(validate({ matches: [point("Excel", "Tableur"), point("Excel", "Pack Office")] }).level).toBe("medium");
  });

  it.each([
    "Correspond à 85 %", "Score : 8/10", "Candidat à recruter", "Nous recommandons ce profil", "Excellent profil",
    "Son âge peut poser problème", "Nationalité à vérifier", "Elle est enceinte", "Situation familiale à préciser",
    "Un trou dans le CV entre 2021 et 2022", "Interruption de carrière à expliquer", "Période d’inactivité en 2020",
  ])("never shows « %s »", (text) => {
    const match = validate({ level: "weak", matches: [point("Excel", text)], to_check: [text, "Le permis B est à vérifier."] });
    expect(match.matches).toEqual([]);
    expect(match.to_check).toEqual(["Le permis B est à vérifier."]);
  });

  it.each([
    "Trois ans d’expérience demandés", "Accompagnement de personnes âgées", "Expérience dans le secteur de la santé",
    "Accueil de personnes en situation de handicap", "Disponibilité à partir du 12/10/2027",
  ])("keeps « %s »", (text) => expect(validate({ level: "weak", to_check: [text] }).to_check).toEqual([text]));

  it("throws on another shape", () => {
    expect(() => validate({ level: "Fort" })).toThrow();
    expect(() => validateMatch({ level: "weak", score: 92 }, PROFILE, SOURCE)).toThrow();
  });
});

describe("anonymousProfile", () => {
  it("hides the name wherever the CV repeats it", () => {
    const profile = anonymousProfile(
      { ...PROFILE, skills: ["Référent : DURAND Paul", "petit matériel"] }, { first_name: "Paul", last_name: "Durand" },
    );
    expect(JSON.stringify(profile)).not.toMatch(/durand|paul/i);
    expect(anonymousProfile({ ...PROFILE, skills: ["petit matériel"] }, { first_name: null, last_name: "Petit" }).skills)
      .toEqual(["petit matériel"]);
    expect(anonymousProfile(PROFILE, { first_name: null, last_name: null })).toEqual(PROFILE);
  });
});

it("hides both names of a person, with or without accents, and the parts of a compound name", () => {
  const profile = anonymousProfile(
    { ...PROFILE, skills: ["Lea MARTIN-DUPUY", "Référence : Dupuy", "Léa Durand"] },
    { first_name: "Léa", last_name: "Durand" }, { first_name: "Léa", last_name: "Martin-Dupuy" },
  );
  expect(profile.skills).toEqual(["[nom] [nom]", "Référence : [nom]", "[nom] [nom]"]);
});

describe("buildMatchPrompt", () => {
  it("leaves out what the job sheet does not say", () => {
    const prompt = buildMatchPrompt({ job_title: "Comptable", tasks: null, contract: undefined, working_hours: [] }, PROFILE);
    expect(prompt).toContain("Poste : Comptable\n");
    expect(prompt).not.toMatch(/: null|undefined|Tâches :|Contrat :|Horaires :/);
  });
});
