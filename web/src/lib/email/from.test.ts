import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/env", () => ({
  env: {
    resendFrom: vi.fn(() => "RecruitAI <contact@siveva.com>"),
  },
}));

import { resendFromAddress } from "@/lib/email/from";
import { env } from "@/lib/env";

describe("resendFromAddress", () => {
  beforeEach(() => {
    vi.mocked(env.resendFrom).mockReturnValue("RecruitAI <contact@siveva.com>");
  });

  it("keeps the mailbox and uses the agency display name", () => {
    expect(resendFromAddress("Interim Express")).toBe("Interim Express <contact@siveva.com>");
  });

  it("strips angle brackets from the display name", () => {
    expect(resendFromAddress('Agence "Nord" <x>')).toBe("Agence Nord x <contact@siveva.com>");
  });

  it("falls back to the configured name when agency is empty", () => {
    expect(resendFromAddress("  ")).toBe("RecruitAI <contact@siveva.com>");
  });
});
