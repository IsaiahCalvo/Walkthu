import { cleanMarkNote, MARK_NOTE_MAX } from "@/vendor/survey-viewer/src/utils/markNote";
import { cleanMarkSubject, MARK_SUBJECT_MAX } from "@/vendor/survey-viewer/src/utils/markSubject";

/**
 * A mark's own Subject ("Fire door" in place of "Cloud") and its Note, as
 * Survey's (src/utils/markSubject.js and markNote.js). A mark drawn here keeps
 * them on its stroke, one of the PDF's own marks on its saved style. A blank
 * one is left out: the database refuses "".
 */
export type MarkWords = { subject?: string; note?: string };

/** Typed words ready to save: "" when blank. */
export function cleanMarkWords(words: MarkWords): MarkWords {
  return {
    ...(words.subject === undefined ? {} : { subject: cleanMarkSubject(words.subject) }),
    ...(words.note === undefined ? {} : { note: cleanMarkNote(words.note) }),
  };
}

/** A mark (or a PDF mark's style) with typed words on it; the same object when nothing changes. */
export function withMarkWords<T extends MarkWords>(holder: T, words: MarkWords): T {
  const next = { ...holder };
  let changed = false;
  for (const [key, value] of Object.entries(cleanMarkWords(words)) as Array<["subject" | "note", string]>) {
    if ((holder[key] ?? "") === value) continue;
    changed = true;
    if (value) next[key] = value;
    else delete next[key];
  }
  return changed ? next : holder;
}

const holds = (value: unknown, max: number) =>
  typeof value === "string" && value.length > 0 && Array.from(value).length <= max && !value.includes("\0");

export const isMarkSubject = (value: unknown): value is string => holds(value, MARK_SUBJECT_MAX);
export const isMarkNote = (value: unknown): value is string => holds(value, MARK_NOTE_MAX);
