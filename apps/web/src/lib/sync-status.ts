// Sync status (Nightly "sync-status"), Survey's SyncStatusChip at the foot of
// the left rail. What it says comes from two facts: is this device online,
// and how many changes wait on it to go up (Nodes, marks, notes, comments,
// photos and recordings kept by the offline outboxes).
//
// The words carry the meaning; the dot only repeats it (--ok for saved,
// --warn for anything still waiting), so it never says it by colour alone.

export type SyncState = "saved" | "saving" | "waiting" | "offline";
export type SyncTone = "ok" | "warn";

export type SyncStatusView = {
  state: SyncState;
  tone: SyncTone;
  /** The full words, for the tooltip, the card and screen readers. */
  label: string;
  /** One or two words that fit under the dot in the 48px rail. */
  short: string;
  /** What happens next, in the card. */
  detail: string;
};

export type SyncFacts = {
  online: boolean;
  waiting: number;
  /** Changes have waited a while with a connection: sending isn't working. */
  stalled?: boolean;
};

function changes(count: number) {
  return count === 1 ? "1 change" : `${count} changes`;
}

export function syncStatusView({ online, waiting, stalled = false }: SyncFacts): SyncStatusView {
  const count = Math.max(0, Math.floor(waiting));
  if (!online && count > 0) {
    return {
      state: "offline",
      tone: "warn",
      label: `Offline, ${count} waiting`,
      short: "Offline",
      detail: `${changes(count)} kept on this device. They save when you're back online.`,
    };
  }
  if (!online) {
    return {
      state: "offline",
      tone: "warn",
      label: "Offline, all saved",
      short: "Offline",
      detail: "Everything is saved. New changes stay on this device until you're back online.",
    };
  }
  if (count === 0) {
    return {
      state: "saved",
      tone: "ok",
      label: "Saved",
      short: "Saved",
      detail: "Every change is saved.",
    };
  }
  if (stalled) {
    return {
      state: "waiting",
      tone: "warn",
      label: `${count} waiting to save`,
      short: "Waiting",
      detail: `${changes(count)} kept on this device haven't reached the server yet.`,
    };
  }
  return {
    state: "saving",
    tone: "warn",
    label: "Saving…",
    short: "Saving",
    detail: `Sending ${changes(count)}.`,
  };
}

/** How long changes may wait with a connection before "Saving…" turns to "waiting". */
export const SYNC_STALL_MS = 15_000;
