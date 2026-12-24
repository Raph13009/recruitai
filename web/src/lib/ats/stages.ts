export const STAGES = ["to_qualify", "interview_sent", "interview_done", "selected", "rejected"] as const;
export type Stage = (typeof STAGES)[number];

export const STAGE_LABELS: Record<Stage, string> = {
  to_qualify: "À qualifier",
  interview_sent: "Entretien IA envoyé",
  interview_done: "Entretien IA terminé",
  selected: "Retenu",
  rejected: "Écarté",
};

/**
 * Where an interview event moves an application. Events only move forward, up to « Entretien IA terminé »:
 * « Retenu » and « Écarté » are decided, and undone, by a person.
 */
export function stageAfter(current: Stage, event: "interview_sent" | "interview_done"): Stage {
  if (current === "selected" || current === "rejected") return current;
  return STAGES.indexOf(event) > STAGES.indexOf(current) ? event : current;
}

/** A new link lasts 7 days, unless the recruiter chooses otherwise. */
export const DEFAULT_LINK_DAYS = 7;

export type LinkState = "active" | "expired" | "revoked" | "used";

/** A call that started before the expiry may go on for this long. A closed tab also stays « in_progress ». */
const LONGEST_CALL_MS = 2 * 3_600_000;

/** A candidate already in the call may finish it after the expiry, but not after a revocation. */
export function linkState(
  link: {
    status: string; started_at: string | null; expires_at: string | null; revoked_at: string | null;
    attempts_used: number; max_attempts: number;
  },
  now = Date.now(),
): LinkState {
  if (link.attempts_used >= link.max_attempts) return "used";
  if (link.revoked_at) return "revoked";
  const inCall =
    link.status === "in_progress" && link.started_at !== null && now - Date.parse(link.started_at) < LONGEST_CALL_MS;
  if (link.expires_at && Date.parse(link.expires_at) <= now && !inCall) return "expired";
  return "active";
}
