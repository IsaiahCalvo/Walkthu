import {
  dispatchWalkthroughEvent,
  type WalkthroughBrowserEventPayloads,
} from "./walkthrough-events";

type WalkthroughOpenPayload =
  WalkthroughBrowserEventPayloads["walkthrough.open"];

declare global {
  interface Window {
    __pendingWalkthroughOpen?: WalkthroughOpenPayload;
  }
}

export function dispatchQueuedWalkthroughOpen(detail: WalkthroughOpenPayload) {
  window.__pendingWalkthroughOpen = detail;
  dispatchWalkthroughEvent("walkthrough.open", detail);
}

export function clearPendingWalkthroughOpen(detail: WalkthroughOpenPayload) {
  const pending = window.__pendingWalkthroughOpen;
  if (
    pending?.walkthroughId === detail.walkthroughId &&
    pending.name === detail.name
  ) {
    delete window.__pendingWalkthroughOpen;
  }
}

export function consumePendingWalkthroughOpen() {
  const pending = window.__pendingWalkthroughOpen ?? null;
  delete window.__pendingWalkthroughOpen;
  return pending;
}
