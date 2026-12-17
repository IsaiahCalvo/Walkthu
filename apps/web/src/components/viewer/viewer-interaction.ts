"use client";

// The viewer's interaction signal and its Node tool guard, shared by the
// react-pdf viewer and Survey's page engine viewer (KAL-953). Moved as is
// from walkthrough-viewer.tsx.

import { askForAccount } from "@/lib/device-walkthrough/account-needed";
import {
  WALKTHROUGH_VIEWER_INTERACTION_EVENT,
  dispatchWalkthroughSignal,
} from "@/lib/walkthrough-events";

let viewerInteractionRafId: number | null = null;

export function notifyViewerInteraction() {
  if (viewerInteractionRafId !== null) return;
  viewerInteractionRafId = window.requestAnimationFrame(() => {
    viewerInteractionRafId = null;
    dispatchWalkthroughSignal(WALKTHROUGH_VIEWER_INTERACTION_EVENT);
  });
}

/** A no-account file has no nodes: say so instead of arming the Node tool. */
export function refuseNodeTool(tool: string): boolean {
  if (tool !== "place-node") return false;
  askForAccount("nodes");
  return true;
}
