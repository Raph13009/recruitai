import { createHmac } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { TranscriptTurn } from "@/lib/db/types";
import { mergeConversationTurns, tavusCallback, toTimedTurns, verifyTavusSignature } from "@/lib/tavus/transcript";

vi.mock("server-only", () => ({}));
afterEach(() => vi.unstubAllEnvs());

describe("verifyTavusSignature", () => {
  const body = '{"a": 1}';
  const good = createHmac("sha256", "secret").update(body, "utf8").digest("hex");

  it("accepts only the signature of the exact body", () => {
    expect(verifyTavusSignature(body, good, "secret")).toBe(true);
    expect(verifyTavusSignature('{"a":1}', good, "secret")).toBe(false);
    expect(verifyTavusSignature(body, good, "other")).toBe(false);
    expect(verifyTavusSignature(body, null, "secret")).toBe(false);
    expect(verifyTavusSignature(body, good.slice(2), "secret")).toBe(false);
  });
});

describe("toTimedTurns", () => {
  it("keeps what the candidate and the interviewer said", () => {
    const turns = toTimedTurns([
      { role: "system", content: "Consignes", timestamp: 1 },
      { role: "replica", content: " Bonjour ", timestamp: 1_766_484_000.5, duration: 2.25 },
      { role: "user", content: "Bonjour, je suis prêt.", timestamp: 1_766_484_004 },
      { role: "assistant", content: "Très bien." },
      { role: "pal", content: "Commençons." },
      { role: "user", content: "   " },
      { role: "user" },
      null,
    ]);
    expect(turns).toEqual([
      { role: "agent", text: "Bonjour", started_at: "2025-12-23T10:00:00.500Z", duration_seconds: 2.25 },
      { role: "candidate", text: "Bonjour, je suis prêt.", started_at: "2025-12-23T10:00:04.000Z", duration_seconds: null },
      { role: "agent", text: "Très bien.", started_at: null, duration_seconds: null },
      { role: "agent", text: "Commençons.", started_at: null, duration_seconds: null },
    ]);
    expect(toTimedTurns(undefined)).toEqual([]);
  });

  it("splits a long answer without losing text", () => {
    const content = "expérience ".repeat(410).slice(0, 4500).trim();
    const turns = toTimedTurns([{ role: "user", content, timestamp: 1_766_484_000 }]);
    expect(turns).toHaveLength(3);
    expect(turns.every((t) => t.text.length <= 2000)).toBe(true);
    expect(new Set(turns.map((t) => t.started_at)).size).toBe(1);
    expect(turns.map((t) => t.text).join("")).toBe(content);
  });
});

describe("mergeConversationTurns", () => {
  const owner = { sessionId: "s1", agencyId: "a1", attempt: 2 };
  const saved = (id: string, conversation_id: string | null, created_at: string): TranscriptTurn => ({
    id, session_id: "s1", agency_id: "a1", attempt_number: 2, seq: 9, role: "candidate", text: id, created_at,
    started_at: null, duration_seconds: null, conversation_id,
  });

  it("replaces one conversation and orders everything by time", () => {
    const merged = mergeConversationTurns(
      [
        saved("before", "c0", "2026-12-23T09:59:00.000Z"),
        saved("replaced", "c1", "2026-12-23T10:00:10.000Z"),
        saved("audio", null, "2026-12-23T10:05:00.000Z"),
      ],
      "c1",
      [
        { role: "agent", text: "un", started_at: "2026-12-23T10:00:00.000Z", duration_seconds: 1 },
        { role: "candidate", text: "deux", started_at: "2026-12-23T10:00:02.000Z", duration_seconds: 3 },
      ],
      owner,
    );
    expect(merged.map((t) => [t.seq, t.text])).toEqual([[1, "before"], [2, "un"], [3, "deux"], [4, "audio"]]);
    expect(merged[0].id).toBe("before");
    expect(merged[3].id).toBe("audio");
    expect(merged[1]).toMatchObject({
      session_id: "s1", agency_id: "a1", attempt_number: 2, conversation_id: "c1",
      created_at: "2026-12-23T10:00:00.000Z", duration_seconds: 1,
    });
  });
});

describe("tavusCallback", () => {
  it("needs a secret and a public https address", () => {
    vi.stubEnv("PUBLIC_APP_URL", "https://siveva.com/");
    expect(tavusCallback()).toBeNull();
    vi.stubEnv("TAVUS_CALLBACK_SECRET", "secret");
    expect(tavusCallback()).toEqual({
      callback_url: "https://siveva.com/api/webhooks/tavus", callback_secret: "secret",
    });
    vi.stubEnv("PUBLIC_APP_URL", "http://localhost:3000");
    expect(tavusCallback()).toBeNull();
  });
});
