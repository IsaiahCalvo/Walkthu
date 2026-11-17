import type { Dispatch } from "react";
import { dispatchWalkthroughEvent } from "@/lib/walkthrough-events";
import type { ConfirmedNode } from "./node-outbox";
import type { PinLayerAction } from "./pin-state";

/** Swaps a placed Node's stand-in for the saved one and tells the app it exists. */
export function confirmPlacedNode({
  dispatch,
  walkthroughId,
  tempId,
  node,
}: {
  dispatch: Dispatch<PinLayerAction>;
  walkthroughId: string;
  tempId: string;
  node: ConfirmedNode;
}) {
  dispatch({
    type: "OPTIMISTIC_NODE_CONFIRMED",
    tempId,
    node: {
      id: node.id,
      floor_id: node.floorId,
      title: node.title,
      nodeTypeId: node.nodeTypeId,
      pageIndex: node.pageIndex,
      xPct: node.xPct,
      yPct: node.yPct,
      updated_at: node.updatedAt,
      created_during_recording_id: node.createdDuringRecordingId,
    },
  });
  dispatchWalkthroughEvent("walkthrough.node.created", {
    walkthroughId,
    nodeId: node.id,
    counted: true,
    tempId,
  });
}
