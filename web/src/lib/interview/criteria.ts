// The four fixed criteria of the analysis. Shared by the model prompt, the page and the exports.

export const CRITERIA = [
  {
    key: "relevance", label: "Pertinence métier",
    expects: "son expérience et ses connaissances déclarées répondent aux tâches et à l'expérience de la fiche",
  },
  {
    key: "precision", label: "Précision",
    expects: "il donne des faits : durées, outils, volumes, étapes, responsabilités",
  },
  {
    key: "examples", label: "Exemples concrets",
    expects: "il raconte des situations vécues : contexte, ce qu'il a fait, résultat",
  },
  {
    key: "consistency", label: "Cohérence avec les attendus",
    expects: "ce qu'il déclare est compatible avec les conditions de la fiche : lieu, horaires, début, contrat, exigences",
  },
] as const;

export type CriterionKey = (typeof CRITERIA)[number]["key"];

/** What a recruiter can choose. */
export const HUMAN_LEVELS = ["solid", "satisfactory", "to_explore"] as const;
export type HumanLevel = (typeof HUMAN_LEVELS)[number];
export type CriterionLevel = HumanLevel | "not_covered";

export const LEVEL_LABELS: Record<CriterionLevel, string> = {
  solid: "Solide",
  satisfactory: "Satisfaisant",
  to_explore: "À creuser",
  not_covered: "Non abordé",
};

export const criterionLabel = (key: CriterionKey) => CRITERIA.find((c) => c.key === key)?.label ?? key;

export type CriteriaReview = Partial<Record<CriterionKey, HumanLevel>>;

/** The level a recruiter chose, or null when it is the one of the AI. */
export function changedLevel(
  criterion: { key: CriterionKey; level: CriterionLevel },
  review: CriteriaReview | undefined,
): HumanLevel | null {
  const chosen = review?.[criterion.key];
  return chosen && chosen !== criterion.level ? chosen : null;
}

/** How a candidate answered a demanding question, on substance only. */
export const ANSWER_LABELS = {
  direct: "Réponse directe et argumentée",
  clarification: "Demande de précision avant de répondre",
  nuanced: "Réponse nuancée",
  evasive: "Esquive ou réponse à côté",
  contradiction: "Contradiction avec un propos tenu plus tôt",
} as const;
export type AnswerKind = keyof typeof ANSWER_LABELS;
export const ANSWER_KINDS = Object.keys(ANSWER_LABELS) as AnswerKind[];

export const MAX_NOTES = 5000;

/** Shown under the report and in the PDF. */
export const AI_LIMITS_NOTICE =
  "Analyse générée par une IA, uniquement à partir de ce qui a été dit pendant l’entretien, comparé au CV quand il y en a un. Elle a des limites et peut se tromper : elle aide la décision d’un recruteur, elle ne la remplace pas.";
