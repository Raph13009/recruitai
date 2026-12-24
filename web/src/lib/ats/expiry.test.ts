import { describe, expect, it } from "vitest";
import { endOfParisDay, expiryIn, formatLastDay, isAllowedExpiry } from "@/lib/ats/expiry";

it.each([
  ["2027-01-10", "2027-01-10T22:59:59.000Z"], ["2027-07-10", "2027-07-10T21:59:59.000Z"],
  // The clocks change on these days.
  ["2027-03-28", "2027-03-28T21:59:59.000Z"], ["2027-10-31", "2027-10-31T22:59:59.000Z"],
])("ends on %s at midnight in Paris", (day, utc) => expect(endOfParisDay(day)).toBe(utc));

it("counts the days from the day in Paris", () => {
  expect(expiryIn(7, Date.parse("2026-12-24T10:00:00Z"))).toBe("2026-12-31T22:59:59.000Z");
  // Already the 25th in Paris.
  expect(expiryIn(1, Date.parse("2026-12-24T23:30:00Z"))).toBe("2026-12-26T22:59:59.000Z");
});

describe("isAllowedExpiry", () => {
  const now = Date.parse("2026-12-24T10:00:00Z");
  it.each([
    ["2026-12-24", true], ["2026-12-23", false], ["2027-03-24", true], ["2027-03-25", false], ["2027-02-30", false], ["demain", false],
  ])("%s → %s", (day, allowed) => expect(isAllowedExpiry(day, now)).toBe(allowed));
});

it("names the last day in Paris", () => {
  expect(formatLastDay("2026-12-31T22:59:59.000Z")).toBe("jeudi 31 décembre 2026");
});
