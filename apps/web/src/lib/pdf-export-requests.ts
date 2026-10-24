import { dispatchWalkthroughEvent } from "./walkthrough-events";

// A tab can request a download before its viewer has mounted.
const pending = new Set<string>();

export function requestWalkthroughPdfExport(walkthroughId: string) {
  pending.add(walkthroughId);
  dispatchWalkthroughEvent("walkthrough.export.requested", { walkthroughId });
}

export function consumeWalkthroughPdfExport(walkthroughId: string) {
  return pending.delete(walkthroughId);
}
