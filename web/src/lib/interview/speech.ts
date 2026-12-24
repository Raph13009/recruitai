import type { TranscriptTurn } from "@/lib/db/types";
import { isSmallTalk } from "@/lib/interview/small-talk";

// Measures of how the answers were spoken: words, durations and gaps of the transcript. Nothing is deduced from them.

export interface SpeechIndicators {
  rate: "slow" | "moderate" | "fast" | null;
  format: "short" | "balanced" | "long" | null;
  fluency: "fluent" | "some_hesitations" | null;
  /** Average time before an answer. */
  thinking_seconds: number | null;
}

/** Below three answers, one of them would decide the result alone. */
const MIN_ANSWERS = 3;
/** A shorter total gives an unstable rate. */
const MIN_TIMED_SECONDS = 20;
/** Everyday French is near 150 words per minute, pauses included. */
const SLOW_BELOW_WPM = 120;
const FAST_ABOVE_WPM = 180;
/** Nobody speaks faster: the duration of the turn is wrong. */
const IMPOSSIBLE_WPM = 400;
/** About one or two sentences. */
const SHORT_BELOW_WORDS = 20;
/** About half a minute of speech. */
const LONG_ABOVE_WORDS = 80;
/** With fewer words, a single "euh" changes the result. */
const MIN_WORDS_FOR_FLUENCY = 50;
/** Ordinary speech has about two filler words per hundred. */
const HESITANT_FROM_PER_100_WORDS = 3;
/** A longer silence is a cut or an interruption, not a reflection. */
const LONGEST_THINKING_SECONDS = 30;

const FILLERS = /(?<![\p{L}\p{N}])(?:e+u+h+|h+e+u+|h+u+m+|h+m+|m+h+)(?![\p{L}\p{N}])/giu;
const WORDS = /[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu;

const count = (text: string, pattern: RegExp) => text.match(pattern)?.length ?? 0;
const sum = (values: number[]) => values.reduce((total, v) => total + v, 0);

interface SpokenTurn {
  role: TranscriptTurn["role"];
  text: string;
  conversation: string | null;
  /** Milliseconds, or null without an exact time. */
  start: number | null;
  seconds: number | null;
}

/** One entry per time someone spoke: a long turn is saved in several rows with the same start. */
function spokenTurns(turns: TranscriptTurn[]): SpokenTurn[] {
  const spoken: SpokenTurn[] = [];
  for (const turn of turns) {
    if (!turn.text.trim()) continue;
    const start = turn.started_at ? Date.parse(turn.started_at) : null;
    const last = spoken.at(-1);
    if (last && start !== null && last.start === start && last.role === turn.role && last.conversation === turn.conversation_id) {
      last.text += ` ${turn.text}`;
      continue;
    }
    const seconds = turn.duration_seconds !== null && turn.duration_seconds > 0 ? turn.duration_seconds : null;
    spoken.push({ role: turn.role, text: turn.text, conversation: turn.conversation_id, start, seconds });
  }
  return spoken;
}

/** What each person said before the other one spoke. */
function exchanges(turns: TranscriptTurn[]): SpokenTurn[][] {
  const groups: SpokenTurn[][] = [];
  for (const turn of spokenTurns(turns)) {
    const last = groups.at(-1);
    if (last?.[0].role === turn.role) last.push(turn);
    else groups.push([turn]);
  }
  return groups;
}

const isAnswer = (group: SpokenTurn[]) => group[0].role === "candidate";

function speechRate(candidate: SpokenTurn[]): SpeechIndicators["rate"] {
  const timed = candidate.flatMap(({ text, start, seconds }) => {
    const words = count(text.replace(FILLERS, " "), WORDS);
    return start !== null && seconds !== null && (words * 60) / seconds <= IMPOSSIBLE_WPM ? [{ words, seconds }] : [];
  });
  const seconds = sum(timed.map((t) => t.seconds));
  if (timed.length < MIN_ANSWERS || seconds < MIN_TIMED_SECONDS) return null;
  const wordsPerMinute = (sum(timed.map((t) => t.words)) * 60) / seconds;
  if (wordsPerMinute < SLOW_BELOW_WPM) return "slow";
  return wordsPerMinute > FAST_ABOVE_WPM ? "fast" : "moderate";
}

/** The middle length, so that one long story does not decide. "Bonjour" and "oui" are not answers. */
function answerFormat(replies: SpokenTurn[][]): SpeechIndicators["format"] {
  const answers = replies.map((r) => r.map((t) => t.text).join(" ")).filter((text) => !isSmallTalk(text));
  if (answers.length < MIN_ANSWERS) return null;
  const lengths = answers.map((text) => count(text, WORDS)).sort((a, b) => a - b);
  const middle = (lengths[Math.floor((lengths.length - 1) / 2)] + lengths[Math.floor(lengths.length / 2)]) / 2;
  if (middle < SHORT_BELOW_WORDS) return "short";
  return middle > LONG_ABOVE_WORDS ? "long" : "balanced";
}

function fluency(answers: SpokenTurn[][]): SpeechIndicators["fluency"] {
  const text = answers.flat().map((t) => t.text).join(" ");
  const words = count(text, WORDS);
  if (answers.length < MIN_ANSWERS || words < MIN_WORDS_FOR_FLUENCY) return null;
  return (count(text, FILLERS) * 100) / words >= HESITANT_FROM_PER_100_WORDS ? "some_hesitations" : "fluent";
}

/** From the end of the question to the start of the answer. An answer that starts before the end is left out. */
function thinkingSeconds(groups: SpokenTurn[][]): number | null {
  const gaps = groups.flatMap((answer, i) => {
    const question = groups[i - 1];
    if (!question || !isAnswer(answer)) return [];
    const { start, conversation } = answer[0];
    if (start === null || question.some((q) => q.start === null || q.seconds === null || q.conversation !== conversation)) return [];
    const end = Math.max(...question.map((q) => q.start! + q.seconds! * 1000));
    const gap = (start - end) / 1000;
    return gap >= 0 && gap <= LONGEST_THINKING_SECONDS ? [gap] : [];
  });
  if (gaps.length < MIN_ANSWERS) return null;
  return Math.round((sum(gaps) / gaps.length) * 10) / 10;
}

/** `turns` belong to one attempt, in the order of the call. */
export function measureSpeech(turns: TranscriptTurn[]): SpeechIndicators {
  const groups = exchanges(turns);
  const answers = groups.filter(isAnswer);
  return {
    rate: speechRate(answers.flat()),
    format: answerFormat(answers),
    fluency: fluency(answers),
    thinking_seconds: thinkingSeconds(groups),
  };
}

export const NOT_MEASURED = "Non mesuré";

const RATE = { slow: "Posé", moderate: "Modéré", fast: "Rapide" } as const;
const FORMAT = { short: "Concis", balanced: "Équilibré", long: "Très développé" } as const;
const FLUENCY = { fluent: "Fluide", some_hesitations: "Quelques hésitations" } as const;

/** The four indicators as text, always in the same order. */
export function describeSpeech(speech: SpeechIndicators): { label: string; value: string }[] {
  const { rate, format, fluency: flow, thinking_seconds: thinking } = speech;
  return [
    { label: "Débit de parole", value: rate ? RATE[rate] : NOT_MEASURED },
    { label: "Format des réponses", value: format ? FORMAT[format] : NOT_MEASURED },
    { label: "Fluidité", value: flow ? FLUENCY[flow] : NOT_MEASURED },
    {
      label: "Temps de réflexion moyen",
      value: thinking === null ? NOT_MEASURED : `${String(thinking).replace(".", ",")} s (indicatif)`,
    },
  ];
}
