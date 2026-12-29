import type { Dispatch } from "react";
import type { PendingNodeChange } from "./node-change-outbox";
import type { PinLayerAction } from "./pin-state";

/** Shows a Node as a change that waits on this device leaves it. */
export function showWaitingChange(dispatch: Dispatch<PinLayerAction>, change: PendingNodeChange) {
  const { nodeId } = change;
  if (change.deleted) {
    dispatch({ type: "NODE_DELETED", nodeId });
    return;
  }
  const { xPct, yPct, nodeTypeId, title } = change.fields;
  if (typeof xPct === "number" && typeof yPct === "number") {
    dispatch({ type: "NODE_POSITION_OPTIMISTIC", pinId: nodeId, xPct, yPct });
  }
  if (nodeTypeId !== undefined) dispatch({ type: "NODE_TYPE_OPTIMISTIC", pinId: nodeId, nodeTypeId });
  if (typeof title === "string") dispatch({ type: "NODE_TITLE_OPTIMISTIC", pinId: nodeId, title });
}
