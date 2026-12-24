import type { Dispatch } from "react";
import { dispatchWalkthroughEvent } from "@/lib/walkthrough-events";
import { resendNodeNote } from "./draft-resend";
import { moveNodeDrafts, type ConfirmedNode } from "./node-outbox";
import { flushPendingNodeChanges, renamePendingNodeChange } from "./node-change-outbox";
import { renamePendingMediaNode } from "@/lib/pending-media";
import { flushPendingMedia } from "./media-upload-or-keep";
import { renameSavedLocation } from "./node-location-overrides";
import type { PinLayerAction } from "./pin-state";
import { noteSavedNode } from "./stand-in-nodes";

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
      droppedAtMs: node.droppedAtMs ?? null,
      suiteDeviceId: node.suiteDeviceId,
      building: node.building,
      wing: node.wing,
      floorLabel: node.floorLabel,
      location: node.location,
    },
  });
  renameSavedLocation(walkthroughId, tempId, node.id);
  // Moves or a Category picked while it waited now go to its saved id.
  renamePendingNodeChange(walkthroughId, tempId, node.id);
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
