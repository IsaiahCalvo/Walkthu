import { dispatchWalkthroughEvent } from "@/lib/walkthrough-events";

/**
 * A walk's new name reaches every place that shows it: this tab's tab pill,
 * Home card and viewer title (the "walkthrough.renamed" event), and the same
 * places in this browser's other tabs (tester report #514: a second tab kept
 * the old name, and its next rename wrote over the first one).
 */
const CHANNEL = "walkthru-walk-renamed";

type RenameMessage = { walkthroughId: string; name: string };

let channel: BroadcastChannel | null = null;

/**
 * Names this browser gave walks lately. Home can be handed a list that was
 * read before the rename landed (or mount after the rename event went by), so
 * it shows these names over the list until the list itself has them
 * (Walkthru #1095: the Documents card kept the old name after a rename in
 * the walk until Documents was opened again).
 */
const RECENT_RENAME_MS = 5 * 60_000;
const recentRenames = new Map<string, { name: string; at: number }>();

function rememberRename(walkthroughId: string, name: string) {
  recentRenames.set(walkthroughId, { name, at: Date.now() });
}

/** The list with this browser's recent renames shown over any older names. */
export function withRecentWalkthroughRenames<T extends { id: string; name: string }>(
  walkthroughs: T[],
  now: number = Date.now(),
): T[] {
  if (!recentRenames.size) return walkthroughs;
  return walkthroughs.map((walkthrough) => {
    const recent = recentRenames.get(walkthrough.id);
    if (!recent) return walkthrough;
    if (recent.name === walkthrough.name || now - recent.at > RECENT_RENAME_MS) {
      // The list has caught up (or the rename is old news): stop covering it.
      recentRenames.delete(walkthrough.id);
      return walkthrough;
    }
    return { ...walkthrough, name: recent.name };
  });
}

/** Test seam: forget remembered renames. */
export function clearRecentWalkthroughRenamesForTests() {
  recentRenames.clear();
}

function getChannel(): BroadcastChannel | null {
  if (channel || typeof BroadcastChannel !== "function") return channel;
  try {
    channel = new BroadcastChannel(CHANNEL);
  } catch {
    channel = null;
  }
  return channel;
}

/** Shows a walk's new name here and in this browser's other tabs. */
export function announceWalkthroughRename(walkthroughId: string, name: string) {
  rememberRename(walkthroughId, name);
  dispatchWalkthroughEvent("walkthrough.renamed", { walkthroughId, name });
  try {
    getChannel()?.postMessage({ walkthroughId, name } satisfies RenameMessage);
  } catch {
    // A closed channel only means the other tabs catch up on their next load.
  }
}

/** Puts other tabs' renames into this tab. Returns a function that stops it. */
export function listenForWalkthroughRenamesInOtherTabs(): () => void {
  const source = getChannel();
  if (!source) return () => {};
  const onMessage = (event: MessageEvent) => {
    const data = event.data as Partial<RenameMessage> | null;
    if (!data || typeof data.walkthroughId !== "string" || typeof data.name !== "string") return;
    rememberRename(data.walkthroughId, data.name);
    dispatchWalkthroughEvent("walkthrough.renamed", {
      walkthroughId: data.walkthroughId,
      name: data.name,
    });
  };
  source.addEventListener("message", onMessage);
  return () => source.removeEventListener("message", onMessage);
}
