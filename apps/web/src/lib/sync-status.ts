// Sync status (flag "sync-status"): Survey's SyncStatusChip at the foot of
// the left rail. What it says comes from two facts: is this device online,
// and how many changes wait on it to go up (Nodes, marks, notes, comments,
// photos and recordings kept by the offline outboxes).
//
// The three states, the dot colours and the words are Survey's
// (src/utils/syncStatusViewModel.js), used where the meaning is the same:
// synced is a green dot, syncing a spinner in the caution colour, and
// offline (or changes stuck on this device) a red dot.

export type SyncState = "synced" | "syncing" | "offline";

export type SyncStatusView = {
  state: SyncState;
  /** The dot's colour (and the spinner's, while syncing). */
  dot: string;
  /** The words, for the tooltip and screen readers. */
  label: string;
  /** The one sentence in the details card. */
  message: string;
  /** Nothing can go up until the person signs in: the card offers it. */
  signIn?: true;
};

export type SyncFacts = {
  online: boolean;
  waiting: number;
  /** Saves on their way up, kept nowhere on this device yet (saves-in-flight.ts). */
  sending?: number;
  /** Changes have waited a while with a connection: sending isn't working. */
  stalled?: boolean;
  /** This page's sign-in has ended (#1075). */
  signedOut?: boolean;
};

const DOT: Record<SyncState, string> = {
  synced: "var(--ok)",
  syncing: "var(--warn)",
  offline: "var(--danger)",
};

function view(state: SyncState, label: string, message: string): SyncStatusView {
  return { state, dot: DOT[state], label, message };
}

/** Survey's words for changes kept on this device. */
function waitingMessage(count: number) {
  if (count === 1) return "1 change is safe locally and waiting to back up.";
  return `${count} changes are safe locally and waiting to back up.`;
}

export function syncStatusView({ online, waiting, sending = 0, stalled = false, signedOut = false }: SyncFacts): SyncStatusView {
  const count = Math.max(0, Math.floor(waiting));
  if (!online && count > 0) {
    return view(
      "offline",
      `Offline · ${count} saved locally`,
      "You are offline; changes are safe on this device and sync when you are back.",
    );
  }
  if (!online) {
    return view(
      "offline",
      "Offline",
      "You are offline; new changes are saved on this device and sync when you are back.",
    );
  }
  if (signedOut) {
    return {
      ...view("offline", "Not saved", "Your sign-in expired. Sign in again to keep saving."),
      signIn: true,
    };
  }
  if (count === 0 && sending > 0) {
    return view(
      "syncing",
      "Saving...",
      stalled
        ? "Backing up is taking longer than usual. Keep this page open."
        : "Your changes are backing up now.",
    );
  }
  if (count === 0) {
    return view("synced", "Up to date", "Everything is backed up to the cloud.");
  }
  if (stalled) {
    return view("offline", "Saved locally", waitingMessage(count));
  }
  return view("syncing", "Saving...", "Changes are saved locally and backing up now.");
}

/** How long changes may wait with a connection before "Saving..." turns to "Saved locally". */
export const SYNC_STALL_MS = 15_000;
