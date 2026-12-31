import { useSyncExternalStore } from "react";

/**
 * What the phone's bottom dock (phone-viewer-dock.tsx) and the right
 * workspace rail (pin-layer/global-workspace-rail.tsx) tell each other, one
 * entry per walk. They live in different parts of the viewer, so they meet
 * here: the rail says it is there, whether it is open and how to open or
 * shut it; the dock says it is on screen, so the rail drops its own floating
 * opener (Survey's phone has one opener for its work panel, on the dock).
 */
export type PhoneDockWorkspace = {
  open: boolean;
  setOpen: (open: boolean) => void;
};

/** The hub sheet, and History in it: the rail foot's button opens that. */
export type PhoneDockHub = PhoneDockWorkspace & { showHistory?: () => void };

type Entry = {
  workspace: PhoneDockWorkspace | null;
  /** The hub sheet (Pages, Search, Bookmarks...), published on a phone. */
  hub: PhoneDockHub | null;
  /** The dock's right place, where Recording stands on a phone. */
  recordPlace: HTMLElement | null;
  docks: number;
};

const entries = new Map<string, Entry>();
const listeners = new Set<() => void>();
const EMPTY: Entry = { workspace: null, hub: null, recordPlace: null, docks: 0 };

function emit() {
  for (const listener of listeners) listener();
}

function update(walkthroughId: string, change: (entry: Entry) => Entry) {
  const next = change(entries.get(walkthroughId) ?? EMPTY);
  if (!next.workspace && !next.hub && !next.recordPlace && next.docks === 0) entries.delete(walkthroughId);
  else entries.set(walkthroughId, next);
  emit();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The rail publishes itself (null when it goes). */
export function publishPhoneDockWorkspace(walkthroughId: string, workspace: PhoneDockWorkspace | null) {
  update(walkthroughId, (entry) => ({ ...entry, workspace }));
}

/**
 * The left rail publishes its phone hub sheet (null when it goes), so a
 * workspace opened from elsewhere can shut it: one sheet at a time.
 */
export function publishPhoneDockHub(walkthroughId: string, hub: PhoneDockHub | null) {
  update(walkthroughId, (entry) => ({ ...entry, hub }));
}

export function readPhoneDockHub(walkthroughId: string | null | undefined): PhoneDockHub | null {
  return walkthroughId ? entries.get(walkthroughId)?.hub ?? null : null;
}

/**
 * The dock publishes its right place (null when it goes); the recording
 * control draws itself there instead of in the top bar (recording-toggle.tsx).
 */
export function publishPhoneDockRecordPlace(walkthroughId: string, recordPlace: HTMLElement | null) {
  if ((entries.get(walkthroughId)?.recordPlace ?? null) === recordPlace) return;
  update(walkthroughId, (entry) => ({ ...entry, recordPlace }));
}

export function readPhoneDockRecordPlace(walkthroughId: string | null | undefined): HTMLElement | null {
  return walkthroughId ? entries.get(walkthroughId)?.recordPlace ?? null : null;
}

export function usePhoneDockRecordPlace(walkthroughId: string | null | undefined): HTMLElement | null {
  return useSyncExternalStore(
    subscribe,
    () => readPhoneDockRecordPlace(walkthroughId),
    () => null,
  );
}

/** The dock counts itself in while it is on screen; returns the count-out. */
export function registerPhoneDock(walkthroughId: string): () => void {
  update(walkthroughId, (entry) => ({ ...entry, docks: entry.docks + 1 }));
  let done = false;
  return () => {
    if (done) return;
    done = true;
    update(walkthroughId, (entry) => ({ ...entry, docks: Math.max(0, entry.docks - 1) }));
  };
}

export function readPhoneDockWorkspace(walkthroughId: string | null | undefined): PhoneDockWorkspace | null {
  return walkthroughId ? entries.get(walkthroughId)?.workspace ?? null : null;
}

export function phoneDockShown(walkthroughId: string | null | undefined): boolean {
  return walkthroughId ? (entries.get(walkthroughId)?.docks ?? 0) > 0 : false;
}

export function usePhoneDockWorkspace(walkthroughId: string | null | undefined): PhoneDockWorkspace | null {
  return useSyncExternalStore(
    subscribe,
    () => readPhoneDockWorkspace(walkthroughId),
    () => null,
  );
}

export function usePhoneDockShown(walkthroughId: string | null | undefined): boolean {
  return useSyncExternalStore(
    subscribe,
    () => phoneDockShown(walkthroughId),
    () => false,
  );
}

/** This walk's own dock, where its sheets look for their reopen buttons. */
export function phoneDockSelector(walkthroughId: string) {
  return `[data-testid="phone-viewer-dock"][data-walkthrough-id="${walkthroughId.replace(/["\\]/g, "\\$&")}"]`;
}

/** For tests. */
export function resetPhoneDockStore() {
  entries.clear();
  emit();
}
