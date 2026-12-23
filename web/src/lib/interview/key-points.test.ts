import { expect, it } from "vitest";
import { DEFAULT_KEY_POINTS, keyPointsFor } from "@/lib/interview/key-points";
import { getDemoJobFacts, jobFactsSchema } from "@/lib/job";
import { PROMPT_PACKS, promptPackJobFacts } from "@/lib/prompt-packs/registry";

const packFacts = promptPackJobFacts(PROMPT_PACKS[0], "Fideliance");

it("uses the job list, then the catalog pack, then the defaults", () => {
  expect(keyPointsFor({ ...packFacts, key_points: ["Permis B"] })).toEqual(["Permis B"]);
  expect(keyPointsFor(packFacts)).toHaveLength(8);
  // Generated jobs reuse the Fideliance pack id for their prompts, but not its key points.
  expect(keyPointsFor({ ...packFacts, job_origin: "brief_import" })).toEqual(DEFAULT_KEY_POINTS);
  expect(keyPointsFor({ ...getDemoJobFacts(), prompt_pack_id: undefined, scenario_id: undefined })).toEqual(
    ["Prétentions salariales", "Disponibilité", "Expérience"],
  );
});

it("accepts 1 to 12 short key points on a job", () => {
  const ok = (key_points: string[]) => jobFactsSchema.safeParse({ ...getDemoJobFacts(), key_points }).success;
  expect(ok(["Permis B"])).toBe(true);
  expect(ok([])).toBe(false);
  expect(ok(Array(13).fill("x"))).toBe(false);
  expect(ok(["x".repeat(81)])).toBe(false);
});
