"use client";

import { useSyncExternalStore } from "react";
import { dispatchWalkthroughEvent } from "@/lib/walkthrough-events";
import { useIsReadonly } from "../viewer-mode";
import { saveNodeChange } from "./node-change-outbox";
import { nodeUpdateCommand } from "./node-history";
import { isUnsavedNodeId } from "./smart-delete-behavior";
import { useRecordNodeHistory } from "./use-node-history";
import type { NodeTypePickerProps } from "./node-type-picker";

// The dock, popup and sidebar may all be showing the same node. Serialize
// its category writes so one slow save cannot undo a newer choice.
const saving = new Set<string>();
const subscribers = new Set<() => void>();
function subscribe(listener: () => void) {
  subscribers.add(listener);
  return () => { subscribers.delete(listener); };
}
function notify() {
  for (const listener of subscribers) listener();
}

export function useNodeCategoryChange({
  walkthroughId, nodeId, nodeTypeId, dispatch,
}: Pick<NodeTypePickerProps, "walkthroughId" | "nodeId" | "nodeTypeId" | "dispatch">) {
  const pending = useSyncExternalStore(subscribe, () => saving.has(nodeId), () => false);
  const currentId = nodeTypeId ?? null;
  const readonly = useIsReadonly();
  const disabled = pending || isUnsavedNodeId(nodeId) || readonly;
  const recordNodeHistory = useRecordNodeHistory();

  async function changeCategory(nextId: string | null) {
    if (nextId === currentId || disabled || saving.has(nodeId)) return;
    saving.add(nodeId);
    notify();
    dispatch({ type: "NODE_TYPE_OPTIMISTIC", pinId: nodeId, nodeTypeId: nextId });
    try {
      const result = await saveNodeChange(walkthroughId, nodeId, { nodeTypeId: nextId });
      if (!result.ok) throw new Error(result.reason);
      recordNodeHistory(
        nodeUpdateCommand(
          walkthroughId,
          nodeId,
          { nodeTypeId: currentId },
          { nodeTypeId: nextId },
        ),
      );
      dispatchWalkthroughEvent("walkthrough.node.updated", {
        walkthroughId,
        nodeId,
        fields: { nodeTypeId: nextId },
      });
    } catch (error) {
      console.warn("[node-type-picker] type change failed", { nodeId, error });
      dispatch({ type: "NODE_TYPE_OPTIMISTIC", pinId: nodeId, nodeTypeId: currentId });
    } finally {
      saving.delete(nodeId);
      notify();
    }
  }

  return { changeCategory, disabled };
}
