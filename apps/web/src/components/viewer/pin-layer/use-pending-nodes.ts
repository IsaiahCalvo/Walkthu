import { useEffect, type Dispatch } from "react";
import { createNodeAction } from "@/app/actions/node-actions";
import { dispatchWalkthroughEvent } from "@/lib/walkthrough-events";
import { confirmPlacedNode } from "./confirm-placed-node";
import { resendDrafts } from "./draft-resend";
import { flushPendingNodes, listPendingNodes } from "./node-outbox";
import { flushPendingNodeChanges, listPendingNodeChanges } from "./node-change-outbox";
import { listPendingMedia } from "@/lib/pending-media";
import { flushPendingGlobalMedia } from "./global-media-outbox";
import { flushPendingMedia } from "./media-upload-or-keep";
import type { PinLayerAction } from "./pin-state";

/**
 * Shows Nodes placed offline again after a reload, and sends them when the
 * walkthrough opens and whenever the connection comes back (KAL-687). What
 * was typed into one goes up once it has its saved id.
 */
export function usePendingNodes({
  walkthroughId,
  dispatch,
  enabled,
}: {
  walkthroughId: string;
  dispatch: Dispatch<PinLayerAction>;
  enabled: boolean;
}) {
  useEffect(() => {
    if (!enabled) return;
    for (const pending of listPendingNodes(walkthroughId)) {
      dispatch({
        type: "OPTIMISTIC_NODE_ADDED",
        node: {
          id: pending.tempId,
          floor_id: pending.floorId,
          title: pending.title,
          nodeTypeId: pending.nodeTypeId,
          pageIndex: pending.pageIndex,
          xPct: pending.xPct,
          yPct: pending.yPct,
          updated_at: pending.placedAt,
          created_during_recording_id: null,
        },
      });
    }

    // Moves, Category changes and deletes made offline (KAL-688).
    for (const change of listPendingNodeChanges(walkthroughId)) {
      if (change.deleted) {
        dispatch({ type: "NODE_DELETED", nodeId: change.nodeId });
        continue;
      }
      const { xPct, yPct, nodeTypeId, title } = change.fields;
      if (typeof xPct === "number" && typeof yPct === "number") {
        dispatch({ type: "NODE_POSITION_OPTIMISTIC", pinId: change.nodeId, xPct, yPct });
      }
      if (nodeTypeId !== undefined) {
        dispatch({ type: "NODE_TYPE_OPTIMISTIC", pinId: change.nodeId, nodeTypeId });
      }
      if (typeof title === "string") {
        dispatch({ type: "NODE_TITLE_OPTIMISTIC", pinId: change.nodeId, title });
      }
    }

    // Photos and videos added offline (KAL-688) show again, marked waiting.
    void listPendingMedia(walkthroughId).then((rows) => {
      for (const media of rows) {
        if (!media.nodeId) continue;
        dispatch({
          type: "MEDIA_UPLOAD_STARTED",
          pinId: media.nodeId,
          upload: {
            localId: media.localId,
            fileName: media.file.name,
            kind: media.kind,
            status: "waiting",
            file: media.file,
          },
        });
      }
    });

    let cancelled = false;
    const flush = () => {
      void flushPendingNodes(walkthroughId, {
        create: createNodeAction,
        onConfirmed: (pending, node) => {
          if (cancelled) return;
          confirmPlacedNode({ dispatch, walkthroughId, tempId: pending.tempId, node });
        },
        onRefused: (pending, reason) => {
          console.warn("[pending-nodes] refused", { tempId: pending.tempId, reason });
          if (cancelled) return;
          dispatch({ type: "OPTIMISTIC_NODE_REMOVED", nodeId: pending.tempId });
          dispatchWalkthroughEvent("walkthrough.node.createFailed", {
            walkthroughId,
            nodeId: pending.tempId,
          });
        },
      })
        .then(async () => {
          await resendDrafts(walkthroughId);
          await flushPendingNodeChanges(walkthroughId);
          if (!cancelled) await flushPendingMedia(walkthroughId, dispatch);
          // Walkthrough-wide files go up even while the Media tab is closed.
          await flushPendingGlobalMedia(walkthroughId);
        })
        .catch(() => undefined);
    };
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (
        listPendingNodes(walkthroughId).length === 0 &&
        listPendingNodeChanges(walkthroughId).length === 0
      ) {
        return;
      }
      event.preventDefault();
      event.returnValue = "";
    };
    flush();
    window.addEventListener("online", flush);
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      cancelled = true;
      window.removeEventListener("online", flush);
      window.removeEventListener("beforeunload", onBeforeUnload);
    };
  }, [walkthroughId, dispatch, enabled]);
}
