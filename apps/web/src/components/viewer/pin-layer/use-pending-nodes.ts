import { useEffect, type Dispatch } from "react";
import { createNodeAction } from "@/app/actions/node-actions";
import { dispatchWalkthroughEvent } from "@/lib/walkthrough-events";
import { confirmPlacedNode } from "./confirm-placed-node";
import { resendDrafts } from "./draft-resend";
import { flushPendingNodes, listPendingNodes } from "./node-outbox";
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
        .then((sent) => {
          if (sent > 0) void resendDrafts(walkthroughId);
        })
        .catch(() => undefined);
    };
    flush();
    window.addEventListener("online", flush);
    return () => {
      cancelled = true;
      window.removeEventListener("online", flush);
    };
  }, [walkthroughId, dispatch, enabled]);
}
