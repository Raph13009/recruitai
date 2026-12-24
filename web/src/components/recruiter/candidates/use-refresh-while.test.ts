import { describe, expect, it } from "vitest";
import { refreshDelay } from "@/components/recruiter/candidates/use-refresh-while";

describe("refreshDelay", () => {
  it("slows down, but goes on after the 6 minutes that the server allows", () => {
    expect([0, 119_000, 120_000, 400_000, 480_000, 3_600_000].map(refreshDelay)).toEqual([
      5_000, 5_000, 15_000, 15_000, 60_000, 60_000,
    ]);
  });
});
