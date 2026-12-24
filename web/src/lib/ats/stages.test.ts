import { describe, expect, it } from "vitest";
import { linkState, stageAfter } from "@/lib/ats/stages";

describe("stageAfter", () => {
  it.each([
    ["to_qualify", "interview_sent", "interview_sent"],
    ["to_qualify", "interview_done", "interview_done"],
    ["interview_sent", "interview_done", "interview_done"],
    // A second link does not hide the interview already done.
    ["interview_done", "interview_sent", "interview_done"],
    ["selected", "interview_done", "selected"],
    ["rejected", "interview_sent", "rejected"],
  ] as const)("%s + %s → %s", (stage, event, next) => expect(stageAfter(stage, event)).toBe(next));
});

describe("linkState", () => {
  const now = Date.parse("2027-01-10T12:00:00Z");
  const link = {
    status: "created", started_at: null, expires_at: "2027-01-12T12:00:00Z", revoked_at: null, attempts_used: 0, max_attempts: 1,
  };
  it.each([
    [{}, "active"],
    [{ expires_at: null }, "active"],
    [{ expires_at: "2027-01-10T12:00:00Z" }, "expired"],
    [{ expires_at: "2027-01-10T11:00:00Z", status: "in_progress", started_at: "2027-01-10T10:30:00Z" }, "active"],
    // The candidate closed the tab: nobody told the server.
    [{ expires_at: "2027-01-10T11:00:00Z", status: "in_progress", started_at: "2027-01-10T10:00:00Z" }, "expired"],
    [{ status: "in_progress", started_at: "2027-01-01T10:00:00Z" }, "active"],
    [{ revoked_at: "2027-01-09T12:00:00Z", status: "in_progress" }, "revoked"],
    [{ expires_at: "2027-01-10T11:00:00Z", attempts_used: 1 }, "used"],
  ] as const)("%o → %s", (patch, state) => expect(linkState({ ...link, ...patch }, now)).toBe(state));
});
