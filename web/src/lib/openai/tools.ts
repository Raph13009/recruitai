import { FACT_FIELDS } from "@/lib/interview/memory";
import { JOB_TOPICS } from "@/lib/interview/tools";

/** OpenAI Realtime function tools — same contract as Gemini interview tools. */
export function openaiInterviewTools() {
  return [
    {
      type: "function" as const,
      name: "record_candidate_fact",
      description:
        "Enregistre une information utile et appropriée liée au travail que le candidat vient de dire, avec ses propres mots. N'enregistre jamais une supposition, ni des propos illégaux, violents, sexuels, abusifs ou absurdes.",
      parameters: {
        type: "object",
        properties: {
          field: {
            type: "string",
            enum: [...FACT_FIELDS],
            description:
              "name, experience_sector, experience_tasks, availability, shift_preference, salary_expectation ou candidate_question.",
          },
          raw: { type: "string", description: "Les mots du candidat, au plus proche de ce qu'il a dit." },
          normalized: {
            type: "string",
            description:
              "Optionnel. availability: 'immediate' ou une date AAAA-MM-JJ. shift_preference: un horaire de la fiche, 'les deux' ou 'aucun'. salary_expectation: un nombre en euros brut par heure. Laisser vide si incertain.",
          },
        },
        required: ["field", "raw"],
      },
    },
    {
      type: "function" as const,
      name: "answer_job_question",
      description:
        "Retourne les faits de la fiche de poste pour répondre à une question du candidat. Réponds uniquement avec ce qui est retourné.",
      parameters: {
        type: "object",
        properties: {
          topic: { type: "string", enum: [...JOB_TOPICS], description: "Sujet de la question." },
        },
        required: ["topic"],
      },
    },
    {
      type: "function" as const,
      name: "end_interview",
      description:
        "À appeler une fois, après avoir remercié le candidat et dit au revoir, quand l'entretien est terminé.",
      parameters: { type: "object", properties: {} },
    },
  ];
}

export { resolveOpenAiVoice as openaiVoiceFromGemini } from "@/lib/interview/openai-voices";
