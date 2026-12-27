import { describe, expect, it } from "vitest";
import type { InterviewReport } from "@/lib/interview/report";
import { factsBySubject, leftoverFacts, unmatchedFacts } from "@/lib/interview/subject-facts";

const report = {
  declared: {
    name: { raw: "Levy", normalized: "Levy" },
    experience_sector: [{ raw: "boulangerie", normalized: "boulangerie" }],
    experience_tasks: [{ raw: "déclaration de TVA", normalized: "déclaration de TVA" }],
    availability: { raw: "pas de travail en ce moment", normalized: "immediate" },
    shift_preference: null,
    salary_expectation: null,
    candidate_questions: [],
  },
} as unknown as InterviewReport;

describe("factsBySubject", () => {
  it("puts experience, tasks and availability under the matching job subjects", () => {
    const facts = factsBySubject(
      ["Motivation pour le poste", "Expérience en structure comparable", "Disponibilité"],
      report,
    );
    expect(facts.get("Expérience en structure comparable")?.map((group) => group.label)).toEqual([
      "Expérience",
      "Tâches déjà faites",
    ]);
    expect(facts.get("Disponibilité")?.[0]?.items[0]?.raw).toBe("pas de travail en ce moment");
    expect(facts.has("Motivation pour le poste")).toBe(false);
  });

  it("keeps the name outside the job subjects", () => {
    expect(unmatchedFacts(report).map((group) => group.label)).toEqual(["Nom donné"]);
  });

  it("keeps a declaration when no job subject matches it", () => {
    expect(leftoverFacts(["Motivation pour le poste"], report).map((group) => group.label)).toEqual([
      "Nom donné",
      "Expérience",
      "Tâches déjà faites",
      "Disponibilité",
    ]);
  });
});
