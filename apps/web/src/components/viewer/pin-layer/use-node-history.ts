"use client";

import { useCallback, useEffect, type Dispatch } from "react";
import { restoreNodeAction } from "@/app/actions/node-actions";
import { cancelQueuedDelete, saveNodeChange } from "./node-change-outbox";
import type { NodePlace } from "@/lib/node-change-conflict";
import { dispatchWalkthroughEvent } from "@/lib/walkthrough-events";
import { useIsReadonly } from "../viewer-mode";
import { useViewerActiveState } from "../viewer-active-state";
import { useViewerHistory } from "../viewer-history";
import {
  isNodeHistoryCommand,
  type NodeHistoryCommand,
  type NodeHistoryOp,
} from "./node-history";
import type { PinLayerAction } from "./pin-state";
import { bringBackStandIn, deleteNodeOrStandIn, savedNodeId } from "./stand-in-nodes";

/** Shows a node operation on screen right away. */
export function applyNodeHistoryOpLocally(
  op: NodeHistoryOp,
  dispatch: Dispatch<PinLayerAction>,
  walkthroughId: string,
): void {
  if (op.type === "delete") {
    dispatch({ type: "NODE_DELETED", nodeId: op.nodeId });
    dispatchWalkthroughEvent("walkthrough.node.deleted", {
      walkthroughId,
      nodeId: op.nodeId,
    });
    return;
  }
  if (op.type === "restore") {
    dispatch({ type: "NODE_RESTORED", nodeId: op.nodeId });
    dispatchWalkthroughEvent("walkthrough.node.placed", {
      walkthroughId,
      nodeId: op.nodeId,
    });
    return;
  }
  const { fields } = op;
  if (fields.xPct !== undefined && fields.yPct !== undefined) {
    dispatch({
      type: "NODE_POSITION_OPTIMISTIC",
      pinId: op.nodeId,
      xPct: fields.xPct,
      yPct: fields.yPct,
    });
  }
  if (fields.title !== undefined) {
    dispatch({
      type: "NODE_TITLE_OPTIMISTIC",
      pinId: op.nodeId,
      title: fields.title,
    });
  }
  if (fields.nodeTypeId !== undefined) {
    dispatch({
      type: "NODE_TYPE_OPTIMISTIC",
      pinId: op.nodeId,
      nodeTypeId: fields.nodeTypeId,
    });
  }
}

export async function saveNodeHistoryOp(
  op: NodeHistoryOp,
  walkthroughId: string,
  base?: NodePlace,
): Promise<boolean> {
  try {
    // Offline (KAL-688): moves, Category changes and deletes are kept on this
    // device and sent later, so Undo and Redo work with no connection too.
    if (op.type === "delete") return await deleteNodeOrStandIn(walkthroughId, op.nodeId);
    const nodeId = savedNodeId(op.nodeId);
    if (op.type === "restore") {
      if (bringBackStandIn(walkthroughId, nodeId) || cancelQueuedDelete(walkthroughId, nodeId)) return true;
      return (await restoreNodeAction({ nodeId })).ok;
    }
    return (await saveNodeChange(walkthroughId, nodeId, op.fields, base)).ok;
  } catch {
    return false;
  }
}

function positionOf(op: NodeHistoryOp | undefined): NodePlace | undefined {
  if (op?.type !== "update") return undefined;
  const { xPct, yPct, pageIndex, floorId } = op.fields;
  if (xPct === undefined && yPct === undefined && pageIndex === undefined && floorId === undefined) return undefined;
  return { xPct, yPct, pageIndex, floorId };
}

/** Replays one side of a node command; puts everything back on failure. */
export async function replayNodeHistoryCommand(
  direction: "undo" | "redo",
  command: NodeHistoryCommand,
  dispatch: Dispatch<PinLayerAction>,
  save: (op: NodeHistoryOp, walkthroughId: string, base?: NodePlace) => Promise<boolean> = saveNodeHistoryOp,
): Promise<boolean> {
  // A step made while the Node was still being saved names its stand-in.
  const known = (op: NodeHistoryOp): NodeHistoryOp => ({ ...op, nodeId: savedNodeId(op.nodeId) });
  const ops = command[direction].ops.map(known);
  const inverse = command[direction === "undo" ? "redo" : "undo"].ops.map(known);
  for (const op of ops)
    applyNodeHistoryOpLocally(op, dispatch, command.walkthroughId);
  const persist = (op: NodeHistoryOp, opposite?: NodeHistoryOp) => {
    const base = positionOf(opposite);
    return base ? save(op, command.walkthroughId, base) : save(op, command.walkthroughId);
  };
  for (let index = 0; index < ops.length; index += 1) {
    if (await persist(ops[index]!, inverse[index])) continue;
    for (let done = index - 1; done >= 0; done -= 1) {
      const back = inverse[done];
      if (back) await persist(back, ops[done]);
    }
    for (const back of inverse) {
      applyNodeHistoryOpLocally(back, dispatch, command.walkthroughId);
    }
    console.warn("[node-history] replay failed", { direction, op: ops[index] });
    return false;
  }
  return true;
}

/** Plugs node steps into the viewer's shared undo timeline. */
export function useNodeHistoryHandler({
  walkthroughId,
  dispatch,
}: {
  walkthroughId: string;
  dispatch: Dispatch<PinLayerAction>;
}) {
  const isReadonly = useIsReadonly();
  const activeViewer = useViewerActiveState();
  const ownsActiveViewer =
    !isReadonly &&
    activeViewer.isActive &&
    activeViewer.walkthroughId === walkthroughId;
  const { register } = useViewerHistory();
  useEffect(() => {
    if (!ownsActiveViewer) return;
    return register("node", async (direction, command) => {
      if (
        !isNodeHistoryCommand(command) ||
        command.walkthroughId !== walkthroughId
      ) {
        return { ok: false };
      }
      const ok = await replayNodeHistoryCommand(direction, command, dispatch);
      return ok ? { ok: true, command } : { ok: false };
    });
  }, [dispatch, ownsActiveViewer, register, walkthroughId]);
}

/**
 * Saves a node change and puts the step it resolves with on the shared undo
 * timeline, in the order the changes were made.
 */
export function useTrackNodeStep() {
  const { track } = useViewerHistory();
  return useCallback(
    (save: () => Promise<NodeHistoryCommand | null | undefined>, groupId?: string | null) =>
      track("node", save, { groupId: groupId ?? null }),
    [track],
  );
}
