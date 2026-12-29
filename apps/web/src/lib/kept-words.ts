/**
 * Words typed in a comment, a reply or an edit and not sent yet, after Survey's
 * utils/keptWords.js. They lived only in the box, so a reload, Back or a phone
 * that ends the app in the background lost them (KAL-1018). They are written
 * to the device on every change and come back when the same box opens again.
 * Sending them, or discarding or cancelling the box, forgets them.
 *
 * A key names the person, the walk and the box, so one person's words never
 * show for another.
 */
const PREFIX = "walkthru:typed-words:";
const KEEP_MS = 30 * 24 * 60 * 60 * 1000;

export type WordsPlace = { floorId: string; pageIndex: number; x: number; y: number };
export type KeptWords = { text: string; mentions?: string[]; place?: WordsPlace };

export const keptWordsKey = (userId: string | null, walkthroughId: string, box: string) =>
  `${PREFIX}${userId ?? "guest"}:${walkthroughId}:${box}`;

export function readKeptWords(key: string | null, now = Date.now()): KeptWords | null {
  if (!key) return null;
  try {
    const kept = JSON.parse(window.localStorage.getItem(key) ?? "null") as (KeptWords & { at?: number }) | null;
    if (!kept || typeof kept.text !== "string" || !kept.text.trim()) return null;
    if (!(now - Number(kept.at) < KEEP_MS)) {
      dropKeptWords(key);
      return null;
    }
    return kept;
  } catch {
    return null;
  }
}

/** Blank words forget the box. A full or blocked store loses nothing on screen. */
export function keepWords(key: string | null, words: KeptWords, now = Date.now()) {
  if (!key) return;
  if (!words.text.trim()) return dropKeptWords(key);
  try {
    window.localStorage.setItem(key, JSON.stringify({ ...words, at: now }));
  } catch {
    /* full or blocked */
  }
}

export function dropKeptWords(key: string | null) {
  if (!key) return;
  try {
    window.localStorage.removeItem(key);
  } catch {
    /* blocked */
  }
}
