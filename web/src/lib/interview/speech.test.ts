import { describe, expect, it } from "vitest";
import type { TranscriptTurn } from "@/lib/db/types";
import { countAnswers, isIncompleteInterview } from "@/lib/interview/incomplete";
import { describeSpeech, measureSpeech } from "@/lib/interview/speech";

const T0 = Date.parse("2026-12-23T10:00:00.000Z");
let seq = 0;
const say = (
  role: "agent" | "candidate", text: string, at: number | null, seconds: number | null, conversation = "c",
): TranscriptTurn => ({
  id: `t${++seq}`, session_id: "s", agency_id: "a", attempt_number: 1, seq, role, text,
  created_at: new Date(T0).toISOString(), started_at: at === null ? null : new Date(T0 + at * 1000).toISOString(),
  duration_seconds: seconds, conversation_id: conversation,
});
const words = (n: number) => Array(n).fill("mot").join(" ");

/** Questions of 5 seconds, each followed by an answer after `gap` seconds. */
const interview = (count: number, answer: { words: number; seconds: number; gap: number; text?: string }) =>
  Array.from({ length: count }, (_, i) => [
    say("agent", "Une question ?", i * 100, 5),
    say("candidate", answer.text ?? words(answer.words), i * 100 + 5 + answer.gap, answer.seconds),
  ]).flat();

describe("measureSpeech", () => {
  it("measures the rate, the length and the time before the answers", () => {
    expect(measureSpeech(interview(3, { words: 30, seconds: 12, gap: 1.5 }))).toEqual({
      rate: "moderate", format: "balanced", fluency: "fluent", thinking_seconds: 1.5,
    });
    expect(measureSpeech(interview(3, { words: 15, seconds: 10, gap: 0 }))).toMatchObject({ rate: "slow", format: "short" });
    expect(measureSpeech(interview(3, { words: 100, seconds: 30, gap: 0 }))).toMatchObject({ rate: "fast", format: "long" });
  });

  it("does not take a courtesy reply for a short answer", () => {
    const answers = interview(3, { words: 40, seconds: 15, gap: 1 });
    const replies = ["Bonjour", "Oui.", "Oui, c'est bon.", "D'accord, merci."].flatMap((text, i) => [
      say("agent", "Une question ?", 1000 + i * 100, 5), say("candidate", text, 1006 + i * 100, 1),
    ]);
    expect(measureSpeech([...answers, ...replies]).format).toBe("balanced");
    expect(measureSpeech(interview(3, { words: 0, seconds: 1, gap: 1, text: "Deux ans." })).format).toBe("short");
    expect(measureSpeech(replies).format).toBeNull();
  });

  it("measures nothing without enough answers", () => {
    const none = { rate: null, format: null, fluency: null, thinking_seconds: null };
    expect(measureSpeech([])).toEqual(none);
    expect(measureSpeech(interview(2, { words: 100, seconds: 40, gap: 1 }))).toEqual(none);
  });

  it("measures no time without exact times", () => {
    const untimed = interview(4, { words: 30, seconds: 12, gap: 1 }).map((t) => ({ ...t, started_at: null, duration_seconds: null }));
    expect(measureSpeech(untimed)).toEqual({ rate: null, format: "balanced", fluency: "fluent", thinking_seconds: null });
  });

  it("leaves out an answer that overlaps the question, a cut and another call", () => {
    const usual = interview(3, { words: 30, seconds: 12, gap: 2 });
    const around = (at: number, conversation = "c") => [say("agent", "Q ?", 1000, 5), say("candidate", words(30), at, 12, conversation)];
    for (const odd of [around(1003), around(1090), around(1006, "other")]) {
      expect(measureSpeech([...usual, ...odd]).thinking_seconds).toBe(2);
    }
    expect(measureSpeech(interview(3, { words: 30, seconds: 12, gap: -3 })).thinking_seconds).toBeNull();
  });

  it("counts a long answer saved in several rows once", () => {
    const whole = interview(3, { words: 60, seconds: 24, gap: 1 });
    const split = whole.flatMap((t) =>
      t.role === "agent" ? [t] : [{ ...t, text: words(30) }, { ...t, id: `${t.id}b`, text: words(30) }]);
    expect(measureSpeech(split)).toEqual(measureSpeech(whole));
    expect(countAnswers(split)).toBe(3);
  });

  it("ignores durations that cannot be true", () => {
    for (const seconds of [0, -4, 0.5]) {
      expect(measureSpeech(interview(3, { words: 30, seconds, gap: 1 })).rate).toBeNull();
    }
  });

  it("counts filler words, not the words that contain them", () => {
    const hesitant = `Euh, ${words(8)} heu ${words(8)}`;
    expect(measureSpeech(interview(3, { words: 0, seconds: 12, gap: 1, text: hesitant })).fluency).toBe("some_hesitations");
    const fluent = `heureux humain ${words(18)}`;
    expect(measureSpeech(interview(3, { words: 0, seconds: 12, gap: 1, text: fluent })).fluency).toBe("fluent");
  });
});

it("says when something is not measured", () => {
  const values = (turns: TranscriptTurn[]) => describeSpeech(measureSpeech(turns)).map((i) => i.value);
  expect(values([])).toEqual(Array(4).fill("Non mesuré"));
  expect(values(interview(3, { words: 30, seconds: 12, gap: 1.5 }))).toEqual(["Modéré", "Équilibré", "Fluide", "1,5 s (indicatif)"]);
});

describe("isIncompleteInterview", () => {
  const turns = interview(3, { words: 5, seconds: 3, gap: 1 });
  const ended = (end_reason: "left" | "completed", duration_seconds: number | null) => ({ end_reason, duration_seconds });

  it("needs an early departure and too little said", () => {
    expect(isIncompleteInterview(ended("left", 119), turns)).toBe(true);
    expect(isIncompleteInterview(ended("left", 600), turns.slice(0, 4))).toBe(true);
    expect(isIncompleteInterview(ended("left", 120), turns)).toBe(false);
    expect(isIncompleteInterview(ended("left", null), turns)).toBe(false);
    expect(isIncompleteInterview(ended("completed", 10), [])).toBe(false);
  });
});
