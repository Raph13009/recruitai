import { describe, expect, it } from "vitest";
import { askedToLeave, countAnswers, isIncompleteInterview } from "@/lib/interview/incomplete";

/** One line per turn: "I" for the interviewer, "C" for the candidate. */
const call = (...lines: string[]) =>
  lines.map((line) => ({ role: line.startsWith("I") ? ("agent" as const) : ("candidate" as const), text: line.slice(3) }));

const START = ["I: Bonjour Monsieur Benali, m'entendez-vous ?", "C: Bonjour, oui, je vous entends bien."];
const ANSWERS = [
  "I: Quelle expérience avez-vous ?", "C: Trois ans en cabinet.", "I: Quels outils ?", "C: Sage et Excel.",
  "I: Quand êtes-vous disponible ?", "C: Dès lundi.",
];
const LEAVES = ["I: Et vos tâches ?", "C: Désolé, je dois y aller, j'ai un rendez-vous.", "I: Merci, au revoir."];

describe("askedToLeave", () => {
  it.each([
    "Désolé, je dois y aller.", "Il faut que je vous laisse.", "Je vais devoir raccrocher.", "On peut arrêter l’entretien ?",
    "Je préfère arrêter là.", "Bon, au revoir.",
  ])("hears « %s »", (text) => {
    expect(askedToLeave(call(...START, ANSWERS[0], ANSWERS[1], ANSWERS[2], `C: ${text}`, "I: Merci, au revoir."))).toBe(true);
  });

  it.each([
    ["a normal goodbye", [...START, ...ANSWERS, "I: Merci, bonne journée, au revoir.", "C: Au revoir."]],
    ["a goodbye after the last question", [...START, ...ANSWERS, "I: Avez-vous des questions ?", "C: Non, je dois y aller, au revoir."]],
    ["a candidate who stays", [...START, "I: Vos horaires ?", "C: Je dois partir à 17 h le mardi.", ...ANSWERS, "I: Au revoir."]],
    ["another meaning", [...START, "I: Pourquoi changer ?", "C: Je vais partir de mon cabinet en juin."]],
  ])("does not mistake %s", (_, lines) => {
    expect(askedToLeave(call(...lines))).toBe(false);
  });
});

describe("countAnswers", () => {
  it("leaves out greetings, courtesy replies and goodbyes", () => {
    expect(countAnswers(call(...START, "I: On commence ?", "C: Oui, allô ?", "I: Bien.", "C: Au revoir, bonne journée."))).toBe(0);
    expect(countAnswers(call(...START, ...ANSWERS, ...LEAVES))).toBe(3);
  });
});

describe("isIncompleteInterview", () => {
  const ended = (end_reason: "left" | "completed", duration_seconds: number | null) => ({ end_reason, duration_seconds });

  it("finds an interview with one answer", () => {
    const turns = call(...START, ANSWERS[0], ANSWERS[1], ...LEAVES);
    expect(isIncompleteInterview(ended("left", 300), turns)).toBe(true);
  });

  it("never takes a finished interview, even a short one that the candidate closed", () => {
    const finished = [...START, ...ANSWERS, "I: Merci pour vos réponses, au revoir."];
    expect(isIncompleteInterview(ended("completed", 30), [])).toBe(false);
    expect(isIncompleteInterview(ended("left", 100), call(...finished))).toBe(false);
    expect(isIncompleteInterview(ended("left", 100), call(...START, ...ANSWERS, "I: Avez-vous des questions ?"))).toBe(false);
    expect(isIncompleteInterview(ended("left", 100), call(...START, ...ANSWERS))).toBe(true);
  });
});
