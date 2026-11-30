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
    dispatchWalkthroughEvent("walkthrough.renamed", {
      walkthroughId: data.walkthroughId,
      name: data.name,
    });
  };
  source.addEventListener("message", onMessage);
  return () => source.removeEventListener("message", onMessage);
}
