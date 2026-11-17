"use client";

import { useTransition, type Dispatch } from "react";
import { saveNodeChange } from "./node-change-outbox";
import { nodeUpdateCommand } from "./node-history";
import { useRecordNodeHistory } from "./use-node-history";
import { dispatchWalkthroughEvent } from "@/lib/walkthrough-events";
import type { NodeTypeRecord } from "@/lib/walkthroughs";
import type { PinLayerAction } from "./pin-state";
import { isUnsavedNodeId } from "./smart-delete-behavior";
import { useIsReadonly } from "../viewer-mode";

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
  /** Template names, so a "Camera" from two Templates reads as two groups. */
  templates?: ReadonlyArray<{ id: string; name: string }>;
  dispatch: Dispatch<PinLayerAction>;
};

export type NodeTypeGroup = { key: string; label: string | null; types: NodeTypeRecord[] };

/** Categories grouped by their Template, in list order. One group (or no
 * Template names) gives a single unlabelled group: nothing to tell apart. */
export function groupNodeTypesByTemplate(
  nodeTypes: readonly NodeTypeRecord[],
  templates: ReadonlyArray<{ id: string; name: string }> | undefined,
): NodeTypeGroup[] {
  const names = new Map((templates ?? []).map((t) => [t.id, t.name]));
  const groups = new Map<string, NodeTypeGroup>();
  for (const type of nodeTypes) {
    const key = type.template_id ?? "walkthrough";
    let group = groups.get(key);
    if (!group) {
      const label = type.template_id
        ? names.get(type.template_id) ?? "Other template"
        : "This walkthrough";
      group = { key, label, types: [] };
      groups.set(key, group);
    }
    group.types.push(type);
  }
  const list = [...groups.values()];
  if (list.length <= 1) return [{ key: "all", label: null, types: [...nodeTypes] }];
  return list;
}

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
  templates,
  dispatch,
}: NodeTypePickerProps) {
  const groups = groupNodeTypesByTemplate(nodeTypes, templates);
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
      const result = await saveNodeChange(walkthroughId, nodeId, { nodeTypeId: nextId });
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
        {groups.map((group) =>
          group.label === null ? (
            group.types.map((type) => (
              <option key={type.id} value={type.id}>
                {type.name}
              </option>
            ))
          ) : (
            <optgroup key={group.key} label={group.label}>
              {group.types.map((type) => (
                <option key={type.id} value={type.id}>
                  {type.name}
                </option>
              ))}
            </optgroup>
          ),
        )}
        {currentId && !current ? (
          <option value={currentId}>Unknown category</option>
        ) : null}
      </select>
    </div>
  );
}
