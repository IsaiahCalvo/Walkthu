import type { Dispatch } from "react";
import { NODE_NOT_FOUND_REASON } from "@/lib/node-change-conflict";
import { announceNodeChangeRefused } from "./node-change-refusals";
import { saveNodeChange } from "./node-change-outbox";
import { nodeUpdateCommand } from "./node-history";
import type { PinLayerAction } from "./pin-state";

/** Saves where a Node was dropped and gives its Undo step; null when nothing was saved. */
export async function saveNodeMove({
  walkthroughId,
  pinId,
  floorId,
  pageIndex,
  from,
  to,
  dispatch,
}: {
  walkthroughId: string | null;
  pinId: string;
  floorId: string;
  pageIndex: number;
  from: { xPct: number; yPct: number };
  to: { xPct: number; yPct: number };
  dispatch: Dispatch<PinLayerAction>;
}) {
  // Offline (KAL-688): the move is kept on this device and sent later.
  const result = await saveNodeChange(
    walkthroughId,
    pinId,
    { ...to, pageIndex, floorId },
    // Where it was, so a move kept offline can't land on a newer one (#610).
    from,
  );
  if (!walkthroughId) return null;
  if (!result.ok) {
    // Refused: put the Node back and say so (node-change-notice.tsx).
    dispatch({ type: "NODE_POSITION_OPTIMISTIC", pinId, ...from });
    // A Node someone else deleted is told by saveNodeChange itself.
    if (result.reason !== NODE_NOT_FOUND_REASON) announceNodeChangeRefused({
      walkthroughId,
      change: { nodeId: pinId, fields: { ...to } },
      reason: result.reason,
    });
    return null;
  }
  return nodeUpdateCommand(
    walkthroughId,
    pinId,
    { ...from, pageIndex, floorId },
    { ...to, pageIndex, floorId },
  );
}
