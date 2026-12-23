import { createHmac, randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { startedInterview, useTemporaryReplay } from "@/lib/recording/test-kit";

vi.mock("server-only", () => ({}));
const analysis = vi.hoisted(() => ({ analyzeWhenReady: vi.fn(async () => {}) }));
vi.mock("@/lib/interview/analysis-service", () => analysis);
vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  after: (run: () => unknown) => void run(),
}));

const cleanup = useTemporaryReplay();
vi.stubEnv("TAVUS_CALLBACK_SECRET", "secret");
afterAll(cleanup);
afterEach(() => void vi.restoreAllMocks());

let db: typeof import("@/lib/db");
let replay: typeof import("@/lib/db/replay");
let interview: Awaited<ReturnType<typeof startedInterview>>;
let conversation: string;

beforeAll(async () => {
  db = await import("@/lib/db");
  replay = await import("@/lib/db/replay");
});
beforeEach(async () => {
  analysis.analyzeWhenReady.mockClear();
  interview = await startedInterview();
  conversation = `c-${randomUUID()}`;
  await replay.linkConversation({
    conversation_id: conversation, session_id: interview.sessionId, agency_id: interview.agencyId,
    attempt_number: 1, created_at: new Date().toISOString(),
  });
  await db.appendTranscript(interview.token, [{ role: "candidate", text: "approximatif" }], conversation);
});

const event = (transcript: unknown, patch = {}) => ({
  conversation_id: conversation, event_type: "application.transcription_ready", message_type: "application",
  properties: { transcript }, ...patch,
});
const send = async (payload: unknown, signature?: string) => {
  const { POST } = await import("./route");
  const body = JSON.stringify(payload);
  return POST(new Request("http://localhost/x", {
    method: "POST", body,
    headers: { "x-tavus-signature": signature ?? createHmac("sha256", "secret").update(body).digest("hex") },
  }));
};
const texts = async () => (await db.getTranscript(interview.sessionId, 1)).map((t) => t.text);
const TURNS = [{ role: "user", content: "exact", timestamp: 1_766_484_000, duration: 2 }];

describe("Tavus webhook", () => {
  it("replaces the browser's turns with the timed transcript", async () => {
    expect((await send(event(TURNS))).status).toBe(200);
    const turns = await db.getTranscript(interview.sessionId, 1);
    expect(turns).toHaveLength(1);
    expect(turns[0]).toMatchObject({ text: "exact", started_at: "2025-12-23T10:00:00.000Z", duration_seconds: 2 });
    expect((await replay.getConversation(conversation))?.transcript_received_at).toBeTruthy();
    expect(analysis.analyzeWhenReady).toHaveBeenCalledWith(interview.agencyId, interview.sessionId, 1);
  });

  it("rejects a wrong signature", async () => {
    expect((await send(event(TURNS), "0".repeat(64))).status).toBe(401);
    expect(await texts()).toEqual(["approximatif"]);
  });

  it("ignores other events and unknown conversations", async () => {
    expect((await send(event(TURNS, { event_type: "system.replica_joined" }))).status).toBe(200);
    expect((await send(event(TURNS, { conversation_id: "unknown" }))).status).toBe(200);
    expect(await texts()).toEqual(["approximatif"]);
  });

  it("writes nothing for a repeated event", async () => {
    await send(event(TURNS));
    expect((await send(event([{ role: "user", content: "encore" }]))).status).toBe(200);
    expect(await texts()).toEqual(["exact"]);
    expect(analysis.analyzeWhenReady).toHaveBeenCalledTimes(1);
  });

  it("keeps the browser's turns when the transcript is empty", async () => {
    expect((await send(event([]))).status).toBe(200);
    expect(await texts()).toEqual(["approximatif"]);
    expect((await replay.getConversation(conversation))?.transcript_received_at).toBeTruthy();
  });

  it("lets Tavus retry when the transcript cannot be saved", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { mockReplay } = await import("@/lib/db/replay/mock");
    vi.spyOn(mockReplay, "replaceAttemptTurns").mockRejectedValueOnce(new Error("database down"));
    expect((await send(event(TURNS))).status).toBe(500);
    expect((await replay.getConversation(conversation))?.transcript_received_at).toBeNull();
    expect((await send(event(TURNS))).status).toBe(200);
    expect(await texts()).toEqual(["exact"]);
  });
});

describe("turns written by the browser", () => {
  const save = async (body: unknown) => {
    const { POST } = await import("../../sessions/[token]/transcript/route");
    return POST(new Request("http://localhost/x", { method: "POST", body: JSON.stringify(body) }), {
      params: Promise.resolve({ token: interview.token }),
    });
  };
  const turns = [{ role: "candidate", text: "suite" }];

  it("notes only a conversation of this interview", async () => {
    await save({ turns, conversation_id: conversation });
    await save({ turns, conversation_id: "someone-else" });
    expect((await db.getTranscript(interview.sessionId, 1)).map((t) => t.conversation_id)).toEqual([
      conversation, conversation, null,
    ]);
  });

  it("drops a late turn when the exact transcript is already there", async () => {
    await send(event(TURNS));
    expect((await save({ turns, conversation_id: conversation })).status).toBe(200);
    expect(await texts()).toEqual(["exact"]);
  });
});
