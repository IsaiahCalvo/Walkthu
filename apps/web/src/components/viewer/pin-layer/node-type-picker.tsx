"use client";

import { useEffect, useRef, useState, type Dispatch } from "react";
import { useIsReadonly } from "../viewer-mode";
import { NewCategoryField } from "./new-category-field";
import { useNodeCategoryChange } from "./use-node-category-change";
import type { NodeTypeRecord } from "@/lib/walkthroughs";
import type { PinLayerAction } from "./pin-state";

const ROW_CLASS =
  "flex items-center gap-1.5 px-2 py-1 border-b-[1px] border-[var(--divider-on-surface)] text-[11px] text-[var(--text-on-surface-muted)] select-none";
const SWATCH_CLASS = "h-2.5 w-2.5 shrink-0 rounded-full border border-[var(--divider-on-surface)]";
const SELECT_CLASS =
  "min-w-0 flex-1 cursor-pointer truncate rounded-sm bg-transparent py-0.5 text-[12px] text-[var(--text-on-surface)] outline-none hover:bg-[var(--surface-hover)] focus-visible:ring-1 focus-visible:ring-[var(--accent)] disabled:cursor-default disabled:opacity-60";

/** The picker's last row; never a real Category's id. */
const NEW_CATEGORY = "new-category";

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

/** A Category with no Template and no walk: what is left after its Template,
 * or the Category itself, was deleted from the library. Nodes that used it
 * keep their look, but it is no longer something to pick. */
export function isLibraryLeftover(type: NodeTypeRecord): boolean {
  return !type.template_id && !type.walkthrough_id;
}

/** Categories grouped by their Template, in list order. One group (or no
 * Template names) gives a single unlabelled group: nothing to tell apart.
 * Library leftovers are left out, except the one this node still uses. */
export function groupNodeTypesByTemplate(
  nodeTypes: readonly NodeTypeRecord[],
  templates: ReadonlyArray<{ id: string; name: string }> | undefined,
  currentId: string | null = null,
): NodeTypeGroup[] {
  const names = new Map((templates ?? []).map((t) => [t.id, t.name]));
  const groups = new Map<string, NodeTypeGroup>();
  const choices = nodeTypes.filter(
    (type) => !isLibraryLeftover(type) || type.id === currentId,
  );
  for (const type of choices) {
    const key = type.template_id ?? (type.walkthrough_id ? "walkthrough" : "removed");
    let group = groups.get(key);
    if (!group) {
      const label = type.template_id
        ? names.get(type.template_id) ?? "Other template"
        : type.walkthrough_id
          ? "Only in this walkthrough"
          : "Deleted from the library";
      group = { key, label, types: [] };
      groups.set(key, group);
    }
    group.types.push(type);
  }
  const list = [...groups.values()];
  if (list.length <= 1 && !groups.has("removed")) {
    return [{ key: "all", label: null, types: choices }];
  }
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
  const currentId = nodeTypeId ?? null;
  const groups = groupNodeTypesByTemplate(nodeTypes, templates, currentId);
  const { changeCategory, disabled } = useNodeCategoryChange({
    walkthroughId, nodeId, nodeTypeId, dispatch,
  });
  const readonly = useIsReadonly();
  const [naming, setNaming] = useState(false);
  // The Node may get its saved id, or another Category, while the new one
  // is being made.
  const changeRef = useRef(changeCategory);
  useEffect(() => {
    changeRef.current = changeCategory;
  });
  const current = currentId ? nodeTypes.find((type) => type.id === currentId) : undefined;
  const swatchColor = current
    ? (current.color ?? current.fill_color ?? "transparent")
    : "transparent";

  return (
    <div className={naming ? `${ROW_CLASS} flex-wrap` : ROW_CLASS} data-testid="node-type-row">
      <span
        aria-hidden="true"
        className={SWATCH_CLASS}
        style={{
          backgroundColor: swatchColor,
          borderColor: current?.color ?? undefined,
        }}
      />
      {naming ? (
        <NewCategoryField
          walkthroughId={walkthroughId}
          nodeTypes={nodeTypes.filter((type) => !isLibraryLeftover(type))}
          onMade={(id) => void changeRef.current(id)}
          onClose={() => setNaming(false)}
        />
      ) : (
      <>
      <label className="sr-only" htmlFor={`node-type-${nodeId}`}>
        Category
      </label>
      <select
        id={`node-type-${nodeId}`}
        data-testid="node-type-select"
        value={currentId ?? ""}
        onChange={(event) => {
          if (event.target.value === NEW_CATEGORY) setNaming(true);
          else void changeCategory(event.target.value || null);
        }}
        disabled={disabled}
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
        {readonly ? null : <option value={NEW_CATEGORY}>New Category</option>}
      </select>
      </>
      )}
    </div>
  );
}
