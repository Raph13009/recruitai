/** Notes as they are saved, with the version that tells a newer save from an older one. */
export type SavedNotes = { notes: string; version: number };

export type NotesDraft = {
  text: string;
  /** The saved notes that the text started from. */
  base: SavedNotes;
  /** The newest saved notes seen by the page. */
  latest: SavedNotes;
};

export const isChanged = ({ text, base }: NotesDraft) => text.trim() !== base.notes;

/** True when someone saved other notes since the text was started. */
export const hasConflict = ({ base, latest }: NotesDraft) => latest.version > base.version;

const clean = (latest: SavedNotes): NotesDraft => ({ text: latest.notes, base: latest, latest });

/** The draft next to the notes of the page. What was typed stays, a field without changes follows the page. */
export function draftOf(draft: NotesDraft | null, page: SavedNotes): NotesDraft {
  if (!draft) return clean(page);
  if (page.version <= draft.latest.version) return draft;
  return isChanged(draft) && draft.text.trim() !== page.notes ? { ...draft, latest: page } : clean(page);
}

export const typed = (draft: NotesDraft, text: string): NotesDraft => ({ ...draft, text });

/** After a successful save. The recruiter may have typed more in the meantime. */
export const saved = ({ text }: NotesDraft, latest: SavedNotes): NotesDraft =>
  text.trim() === latest.notes ? clean(latest) : { text, base: latest, latest };
