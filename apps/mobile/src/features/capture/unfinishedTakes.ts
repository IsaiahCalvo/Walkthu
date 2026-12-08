/**
 * Takes the app could not save because it was closed mid-recording
 * (Walkthu #939). Recovery reports them here when the app opens; the app
 * shows one notice. Kept until something listens, so a notice found before
 * the screen is up is not lost.
 */
/** Set on a capture intent whose file has no playable sound, so recovery leaves it alone. */
export const UNFINISHED_TAKE_MARK = "unfinished-take";

type Listener = (count: number) => void;

let pending = 0;
const listeners = new Set<Listener>();

export function noteUnfinishedTake() {
  pending += 1;
  flush();
}

export function onUnfinishedTakes(listener: Listener) {
  listeners.add(listener);
  flush();
  return () => {
    listeners.delete(listener);
  };
}

function flush() {
  if (pending === 0 || listeners.size === 0) return;
  const count = pending;
  pending = 0;
  for (const listener of listeners) listener(count);
}

export function unfinishedTakesMessage(count: number) {
  return count === 1
    ? "A recording stopped when Walkthru closed before you pressed Stop. Its sound could not be saved, so it was not uploaded."
    : `${count} recordings stopped when Walkthru closed before you pressed Stop. Their sound could not be saved, so they were not uploaded.`;
}
