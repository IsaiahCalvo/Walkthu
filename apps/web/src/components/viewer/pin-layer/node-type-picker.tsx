"use client";

import { useTransition, type Dispatch } from "react";
import { updateNodeAction } from "@/app/actions/node-actions";
import { nodeUpdateCommand } from "./node-history";
import { useRecordNodeHistory } from "./use-node-history";
import { dispatchWalkthroughEvent } from "@/lib/walkthrough-events";
import type { NodeTypeRecord } from "@/lib/walkthroughs";
import type { PinLayerAction } from "./pin-state";
import { isUnsavedNodeId } from "./smart-delete-behavior";
import { useIsReadonly } from "../viewer-mode";
import { orUnreachable } from "@/lib/server-reach";

const ROW_CLASS =
  "flex items-center gap-1.5 px-2 py-1 border-b-[1px] border-[var(--divider-on-surface)] text-[11px] text-[var(--text-on-surface-muted)] select-none";
const SWATCH_CLASS = "h-2.5 w-2.5 shrink-0 rounded-full border border-[var(--divider-on-surface)]";
const SELECT_CLASS =
  "min-w-0 flex-1 cursor-pointer truncate rounded-sm bg-transparent py-0.5 text-[12px] text-[var(--text-on-surface)] outline-none hover:bg-[var(--surface-hover)] focus-visible:ring-1 focus-visible:ring-[var(--accent)] disabled:cursor-default disabled:opacity-60";

export type NodeTypePickerProps = {
  walkthroughId: string;
  nodeId: string;
  nodeTypeId: string | null | undefined;
  nodeTypes: readonly NodeTypeRecord[];
  dispatch: Dispatch<PinLayerAction>;
};

/**
 * Lets the user change what kind of node this is at any time. Only the
 * node's type changes; notes, photos and audio hang off the node id, so they
 * stay put.
 */
export function NodeTypePicker({
  walkthroughId,
  nodeId,
  nodeTypeId,
  nodeTypes,
  dispatch,
}: NodeTypePickerProps) {
  const [pending, startTransition] = useTransition();
  const currentId = nodeTypeId ?? null;
  const current = currentId
    ? nodeTypes.find((type) => type.id === currentId)
    : undefined;
  // A node dropped a moment ago has no server id yet; wait for the save.
  const unsaved = isUnsavedNodeId(nodeId);
  const readonly = useIsReadonly();
  const recordNodeHistory = useRecordNodeHistory();

  function handleChange(event: React.ChangeEvent<HTMLSelectElement>) {
    const nextId = event.target.value || null;
    if (nextId === currentId) return;
    const previousId = currentId;
    dispatch({ type: "NODE_TYPE_OPTIMISTIC", pinId: nodeId, nodeTypeId: nextId });
    startTransition(async () => {
      const result = await orUnreachable(updateNodeAction({ nodeId, nodeTypeId: nextId }));
      if (!result.ok) {
        console.warn("[node-type-picker] type change failed", {
          nodeId,
          reason: result.reason,
        });
        dispatch({
          type: "NODE_TYPE_OPTIMISTIC",
          pinId: nodeId,
          nodeTypeId: previousId,
        });
        return;
      }
      recordNodeHistory(
        nodeUpdateCommand(
          walkthroughId,
          nodeId,
          { nodeTypeId: previousId },
          { nodeTypeId: nextId },
        ),
      );
      dispatchWalkthroughEvent("walkthrough.node.updated", {
        walkthroughId,
        nodeId,
        fields: { nodeTypeId: nextId },
      });
    });
  }

  const swatchColor = current
    ? (current.color ?? current.fill_color ?? "transparent")
    : "transparent";

  return (
    <div className={ROW_CLASS} data-testid="node-type-row">
      <span
        aria-hidden="true"
        className={SWATCH_CLASS}
        style={{
          backgroundColor: swatchColor,
          borderColor: current?.color ?? undefined,
        }}
      />
      <label className="sr-only" htmlFor={`node-type-${nodeId}`}>
        Category
      </label>
      <select
        id={`node-type-${nodeId}`}
        data-testid="node-type-select"
        value={currentId ?? ""}
        onChange={handleChange}
        disabled={pending || unsaved || readonly}
        className={SELECT_CLASS}
      >
        <option value="">No category</option>
        {nodeTypes.map((type) => (
          <option key={type.id} value={type.id}>
            {type.name}
          </option>
        ))}
        {currentId && !current ? (
          <option value={currentId}>Unknown category</option>
        ) : null}
      </select>
    </div>
  );
}
