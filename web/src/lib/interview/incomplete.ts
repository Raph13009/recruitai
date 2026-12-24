import type { TranscriptTurn } from "@/lib/db/types";
import type { InterviewReport } from "@/lib/interview/report";
import { asksToLeave, isSmallTalk } from "@/lib/interview/small-talk";

/** Under these limits there is not enough material to judge any criterion. */
export const MIN_INTERVIEW_SECONDS = 120;
export const MIN_INTERVIEW_ANSWERS = 3;
/** "Je dois y aller" ends the call at once, or after a last word. Later, the candidate stayed. */
const LAST_REPLIES = 2;

type Said = Pick<TranscriptTurn, "role" | "text">;

/** The interviewer moves to the end: she offers to answer questions, or says goodbye. */
const CLOSING =
  /(?:avez-vous|vous avez|auriez-vous)\s+(?:(?:encore|d['’]autres|des|une|quelques|vos)\s+){1,2}questions?|au revoir|bonne (?:journée|soirée|continuation)|à bientôt/iu;

/** What each person said before the other one spoke. */
function exchanges(turns: Said[]): Said[] {
  const groups: Said[] = [];
  for (const { role, text } of turns) {
    const last = groups.at(-1);
    if (last?.role === role) last.text += ` ${text}`;
    else if (text.trim()) groups.push({ role, text });
  }
  return groups;
}

const isAnswer = ({ role, text }: Said) => role === "candidate" && !isSmallTalk(text);

export const countAnswers = (turns: Said[]) => exchanges(turns).filter(isAnswer).length;

/** Who started to end the call. An offer made before the first answer belongs to the introduction. */
function endedBy(groups: Said[]): "agent" | "candidate" | null {
  const replies = groups.filter((g) => g.role === "candidate");
  const request = replies.slice(-LAST_REPLIES).find((g) => asksToLeave(g.text));
  const firstAnswer = groups.findIndex(isAnswer);
  const closing = groups.findIndex((g, i) => firstAnswer >= 0 && i > firstAnswer && g.role === "agent" && CLOSING.test(g.text));
  if (request && (closing < 0 || groups.indexOf(request) < closing)) return "candidate";
  return closing < 0 ? null : "agent";
}

/** True when the candidate asked to stop before the interviewer closed the interview. */
export const askedToLeave = (turns: Said[]) => endedBy(exchanges(turns)) === "candidate";

/** True when the candidate left early and too little was said for an analysis. */
export function isIncompleteInterview(
  report: Pick<InterviewReport, "end_reason" | "duration_seconds">,
  turns: Said[],
): boolean {
  if (report.end_reason !== "left" || endedBy(exchanges(turns)) === "agent") return false;
  const tooShort = report.duration_seconds !== null && report.duration_seconds < MIN_INTERVIEW_SECONDS;
  return tooShort || countAnswers(turns) < MIN_INTERVIEW_ANSWERS;
}
