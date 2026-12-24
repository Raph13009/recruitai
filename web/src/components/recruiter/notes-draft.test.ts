import { describe, expect, it } from "vitest";
import { draftOf, hasConflict, isChanged, saved, typed } from "@/components/recruiter/notes-draft";

const page = (notes: string, version: number) => ({ notes, version });

describe("the draft of the notes", () => {
  const opened = draftOf(null, page("A", 1));

  it("follows the page while nothing was typed", () => {
    expect(draftOf(opened, page("B", 2))).toMatchObject({ text: "B" });
    expect(isChanged(draftOf(opened, page("B", 2)))).toBe(false);
  });

  it("keeps what was typed when another recruiter saved, and says so", () => {
    const draft = draftOf(typed(opened, "A et moi"), page("B", 2));
    expect(draft).toMatchObject({ text: "A et moi", latest: page("B", 2) });
    expect(hasConflict(draft)).toBe(true);
    expect(hasConflict(draftOf(typed(opened, "A et moi"), page("A", 1)))).toBe(false);
    expect(hasConflict(draftOf(typed(opened, "B"), page("B", 2)))).toBe(false);
  });

  it("does not go back to the old text between a save and the new page", () => {
    const after = saved(typed(opened, "Mon texte "), page("Mon texte", 2));
    for (const next of [draftOf(after, page("A", 1)), draftOf(after, page("Mon texte", 2))]) {
      expect(next.text).toBe("Mon texte");
      expect(isChanged(next)).toBe(false);
      expect(hasConflict(next)).toBe(false);
    }
  });

  it("keeps what was typed during the save", () => {
    const after = saved(typed(opened, "Un deux"), page("Un", 2));
    expect(after.text).toBe("Un deux");
    expect(isChanged(after)).toBe(true);
    expect(hasConflict(after)).toBe(false);
  });
});
