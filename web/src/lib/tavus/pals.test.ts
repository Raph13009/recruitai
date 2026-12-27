import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("node:fs/promises", () => ({
  mkdir: vi.fn(),
  readFile: vi.fn(async () => { throw new Error("no cache"); }),
  writeFile: vi.fn(),
}));
type Op = { op: string; path: string; value: unknown };
const tavus = vi.hoisted(() => ({
  createPal: vi.fn(async (body: Record<string, unknown>) => ({ pal_id: `new-${body.pipeline_mode}` })),
  listPals: vi.fn(async () => [] as { pal_id: string; pal_name: string; pipeline_mode?: string }[]),
  patchPal: vi.fn(async (id: string, ops: Op[]) => void [id, ops]),
}));
vi.mock("@/lib/tavus/client", async (original) => ({ ...(await original<object>()), ...tavus }));

const PERCEPTION_OFF = { op: "add", path: "/layers/perception", value: { perception_model: "off" } };

describe("Tavus perception of the candidate", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.restoreAllMocks();
    vi.stubEnv("TAVUS_FULL_PAL_ID", "");
    vi.stubEnv("TAVUS_ECHO_PAL_ID", "");
  });
  const ensure = async () => (await import("@/lib/tavus/pals")).ensureRecruitAiPals("prompt");

  it("is off on a new interviewer", async () => {
    await ensure();
    const full = tavus.createPal.mock.calls.map(([body]) => body).find((body) => body.pipeline_mode === "full");
    expect(full?.layers).toMatchObject({ perception: { perception_model: "off" } });
    expect(full?.disclosure_type).toBe("off");
  });

  describe("on an interviewer that already exists", () => {
    beforeEach(() => vi.stubEnv("TAVUS_FULL_PAL_ID", "existing"));

    it("is turned off, even when the prompt update fails", async () => {
      tavus.patchPal.mockImplementation(async (_, ops) => {
        if (ops.some((op) => op.path === "/system_prompt")) throw new Error("rejected");
      });
      await ensure();
      expect(tavus.patchPal).toHaveBeenCalledWith("existing", [
        { op: "replace", path: "/disclosure_type", value: "off" },
      ]);
      expect(tavus.patchPal).toHaveBeenCalledWith("existing", [PERCEPTION_OFF]);
    });

    it("logs a failure and keeps the interview possible", async () => {
      const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
      const { TavusApiError } = await import("@/lib/tavus/client");
      tavus.patchPal.mockRejectedValue(new TavusApiError("conflict", 409));
      await expect(ensure()).resolves.toMatchObject({ fullPalId: "existing" });
      expect(log).toHaveBeenCalled();
    });

    it("does not log when it was already off (304)", async () => {
      const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
      const { TavusApiError } = await import("@/lib/tavus/client");
      tavus.patchPal.mockRejectedValue(new TavusApiError("No changes", 304));
      await ensure();
      expect(log).not.toHaveBeenCalled();
    });
  });
});
