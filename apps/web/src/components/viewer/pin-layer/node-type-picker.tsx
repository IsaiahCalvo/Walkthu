"use client";

import { ValueSelect } from "@/components/ui/value-select";
import { useEffect, useRef, useState, type Dispatch } from "react";
import { useIsReadonly } from "../viewer-mode";
import { DEFAULT_FILL, DEFAULT_RING } from "../node-dock-model";
import { NewCategoryField } from "./new-category-field";
import { useNodeCategoryChange } from "./use-node-category-change";
import type { NodeTypeRecord } from "@/lib/walkthroughs";
import type { PinLayerAction } from "./pin-state";

const ROW_CLASS =
  "flex items-center gap-1.5 px-2 py-1 border-b-[1px] border-[var(--divider-on-surface)] text-[11px] text-[var(--text-on-surface-muted)] select-none";
const SWATCH_CLASS = "h-2.5 w-2.5 shrink-0 rounded-full border border-[var(--divider-on-surface)]";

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
    ? (current.color ?? current.fill_color ?? "var(--accent)")
    : DEFAULT_FILL;

  return (
    <div className={naming ? `${ROW_CLASS} flex-wrap` : ROW_CLASS} data-testid="node-type-row">
      <span
        aria-hidden="true"
        className={SWATCH_CLASS}
        style={{
          backgroundColor: swatchColor,
          // With no Category it is the plain Node, as in the Node bar.
          borderColor: current ? current.color ?? undefined : DEFAULT_RING,
          borderWidth: current ? undefined : 2,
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
      <ValueSelect
        label="Category"
        testId="node-type-select"
        size="sm"
        // Someone who can only view reads the name: no arrow, since no list opens.
        className={`node-type-select phone:-my-1 phone:bg-transparent phone:px-0 ${readonly ? "bg-none! bg-transparent! px-0! [&>svg]:hidden" : ""}`}
        value={currentId ?? ""}
        options={[
          { value: "", label: "No category" },
          ...groups.flatMap((group) => group.types.map((type) => ({
            value: type.id, label: type.name, group: group.label ?? undefined,
          }))),
          ...(currentId && !current ? [{ value: currentId, label: "Unknown category" }] : []),
          ...(readonly ? [] : [{ value: NEW_CATEGORY, label: "New Category" }]),
        ]}
        onChange={(value) => {
          if (value === NEW_CATEGORY) setNaming(true);
          else void changeCategory(value || null);
        }}
        disabled={disabled}
      />
      </>
      )}
    </div>
  );
}
