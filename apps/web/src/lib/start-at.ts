// Settings, "When the app opens" (KAL-1088). Kept on this device, as in Survey.
// Walkthru has always opened on Home, so that stays until somebody picks the other.
const START_KEY = "walkthru.startAt.v1";
const LAST_KEY = "walkthru.lastDocument.v1";

export type StartAt = "last" | "home";
export type LastDocument = { id: string; name: string; ownerId: string };

export function readStartAt(): StartAt {
  try {
    return window.localStorage.getItem(START_KEY) === "last" ? "last" : "home";
  } catch {
    return "home";
  }
}

export function writeStartAt(next: StartAt): StartAt {
  try {
    window.localStorage.setItem(START_KEY, next);
  } catch {
    // A browser that keeps nothing opens on Home.
  }
  return readStartAt();
}

/** The document this person had in front last, or null while Home was. */
export function rememberLastDocument(ownerId: string, last: { id: string; name: string } | null): void {
  try {
    if (last) window.localStorage.setItem(LAST_KEY, JSON.stringify({ ...last, ownerId } satisfies LastDocument));
    else window.localStorage.removeItem(LAST_KEY);
  } catch {
    // Nothing to open next time.
  }
}

/** The document to open now, for somebody who asked for it. Never another person's. */
export function documentToStartWith(ownerId: string): LastDocument | null {
  if (readStartAt() !== "last") return null;
  try {
    const last = JSON.parse(window.localStorage.getItem(LAST_KEY) ?? "null") as Partial<LastDocument> | null;
    return last && typeof last.id === "string" && last.ownerId === ownerId
      ? { id: last.id, name: typeof last.name === "string" ? last.name : "", ownerId }
      : null;
  } catch {
    return null;
  }
}
