import type { Dispatch } from "react";
import type { NodeBefore } from "@/lib/node-change-conflict";
import { dispatchWalkthroughEvent } from "@/lib/walkthrough-events";
import { resendNodeNote } from "./draft-resend";
import { moveNodeDrafts, type ConfirmedNode } from "./node-outbox";
import { flushPendingNodeChanges, renamePendingNodeChange } from "./node-change-outbox";
import { renamePendingMediaNode } from "@/lib/pending-media";
import { flushPendingMedia } from "./media-upload-or-keep";
import { renameSavedLocation } from "./node-location-overrides";
import type { PinLayerAction } from "./pin-state";
import { noteSavedNode, takeSetAside } from "./stand-in-nodes";

function standInSaved(tempId: string, node: ConfirmedNode): PinLayerAction {
  return {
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
      droppedAtMs: node.droppedAtMs ?? null,
      suiteDeviceId: node.suiteDeviceId,
      building: node.building,
      wing: node.wing,
      floorLabel: node.floorLabel,
      location: node.location,
    },
  };
}

/** The Node as the server has it, which later changes start from. */
function placeAndTag({ floorId, pageIndex, xPct, yPct, title }: ConfirmedNode): NodeBefore {
  return { floorId, pageIndex, xPct, yPct, title };
}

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
  noteSavedNode(tempId, node.id, node.title);
  // First, so the open card finds what is being typed under the saved id.
  moveNodeDrafts(walkthroughId, tempId, node.id);
  dispatch(standInSaved(tempId, node));
  renameSavedLocation(walkthroughId, tempId, node.id);
  // Moves or a Category picked while it waited now go to its saved id.
  renamePendingNodeChange(walkthroughId, tempId, node.id, placeAndTag(node));
  void flushPendingNodeChanges(walkthroughId).catch(() => 0);
  void resendNodeNote(walkthroughId, node.id).catch(() => 0);
  void renamePendingMediaNode(walkthroughId, tempId, node.id)
    .then(() => flushPendingMedia(walkthroughId, dispatch))
    .catch(() => 0);
  dispatchWalkthroughEvent("walkthrough.node.created", {
    walkthroughId,
    nodeId: node.id,
    counted: true,
    tempId,
  });
}

/**
 * A Node deleted here before its save was answered turned out to be on the
 * server. The page then knows it as a deleted Node, so Undo can show it again.
 */
export function confirmTakenOffNode({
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
  noteSavedNode(tempId, node.id, node.title);
  dispatch(standInSaved(tempId, node));
  dispatch({ type: "NODE_DELETED", nodeId: node.id });
  renameSavedLocation(walkthroughId, tempId, node.id);
  takeSetAside(walkthroughId, tempId, node.id, placeAndTag(node));
}
