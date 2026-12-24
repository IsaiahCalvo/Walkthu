/**
 * Saves that wait for a short pause in typing.
 *
 * Intended UX: what a person types is sent once they pause, and at once when
 * they leave it: closing the card, going to another Node, or hiding or
 * closing the page. Leaving used to drop the waiting save, so a note typed
 * just before reached the server only with the next resend.
 *
 * One waiting save for each draft key, so the newest typing replaces the
 * last. The key starts with the walkthrough (pin-draft-persistence.ts).
 */
export const TYPING_PAUSE_MS = 750;

type TypedSave = { timer: ReturnType<typeof setTimeout>; send: () => void };

const waiting = new Map<string, TypedSave>();

function take(key: string): TypedSave | undefined {
  const save = waiting.get(key);
  if (!save) return undefined;
  clearTimeout(save.timer);
  waiting.delete(key);
  return save;
}

/** Sends after a pause, in place of what waited under this key. */
export function sendTypedSoon(key: string, send: () => void) {
  take(key);
  watchPage();
  waiting.set(key, { send, timer: setTimeout(() => sendTypedNow(key), TYPING_PAUSE_MS) });
}

export function sendTypedNow(key: string) {
  take(key)?.send();
}

/** Forgets the waiting save: another save takes its place. */
export function dropTyped(key: string) {
  take(key);
}

/** Sends all that waits for one walkthrough, or for every one. */
export function sendAllTypedNow(walkthroughId?: string) {
  const prefix = walkthroughId ? `walkthrough:${walkthroughId}:` : "";
  for (const key of [...waiting.keys()]) if (key.startsWith(prefix)) sendTypedNow(key);
}

let watching = false;

/** A hidden page may never run its timers again, and a closed one never does. */
function watchPage() {
  if (watching || typeof window === "undefined") return;
  watching = true;
  window.addEventListener("pagehide", () => sendAllTypedNow());
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") sendAllTypedNow();
  });
}
