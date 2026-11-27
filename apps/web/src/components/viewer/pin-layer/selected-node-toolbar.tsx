"use client";

import { useLayoutEffect, useState, type Dispatch } from "react";
import { createPortal } from "react-dom";
import type { NodeRecord, NodeTypeRecord, TemplateRecord } from "@/lib/walkthroughs";
import { useViewerActiveState } from "../viewer-active-state";
import { NodeDock } from "../node-dock";
import { useNodeSelectionToolbar } from "./node-selection-toolbar-context";
import type { PinLayerAction } from "./pin-state";
import { useNodeCategoryChange } from "./use-node-category-change";

type Props = {
  walkthroughId: string;
  node: NodeRecord | null;
  selectedCount?: number;
  dragging: boolean;
  templates: TemplateRecord[];
  nodeTypes: NodeTypeRecord[];
  dispatch: Dispatch<PinLayerAction>;
};

export function SelectedNodeToolbar({ node, selectedCount = 0, dragging, ...props }: Props) {
  const { setHasPickedNode, toolbarSlot, visibleTileLimit } = useNodeSelectionToolbar();
  const { isActive } = useViewerActiveState();
  const multiSelected = !node && selectedCount > 1;
  const picked = isActive && (Boolean(node) || multiSelected);

  // A drag picks up a node. Show its controls once the pointer is released.
  useLayoutEffect(() => {
    if (!isActive || !dragging) setHasPickedNode(picked);
  }, [dragging, isActive, picked, setHasPickedNode]);
  useLayoutEffect(() => () => setHasPickedNode(false), [setHasPickedNode]);

  if (!isActive || (!node && !multiSelected) || !toolbarSlot) return null;
  if (multiSelected) {
    return createPortal(
      <div role="toolbar" aria-label="Selected nodes" className="flex items-center gap-2">
        <span className="px-2 py-1 text-xs font-medium text-[var(--text-primary)]">
          {selectedCount} nodes selected
        </span>
      </div>,
      toolbarSlot,
    );
  }
  return createPortal(
    <PickedNodeControls key={node!.id} {...props} node={node!} visibleTileLimit={visibleTileLimit} />,
    toolbarSlot,
  );
}

function PickedNodeControls({
  node, nodeTypes, templates, walkthroughId, dispatch, visibleTileLimit,
}: Omit<Props, "node" | "dragging"> & { node: NodeRecord; visibleTileLimit?: number }) {
  const currentType = nodeTypes.find((type) => type.id === node.nodeTypeId);
  const [browsedTemplateId, setBrowsedTemplateId] = useState<string | null>(null);
  const templateId = browsedTemplateId ?? currentType?.template_id ?? templates[0]?.id ?? null;
  const { changeCategory, disabled } = useNodeCategoryChange({
    walkthroughId, nodeId: node.id, nodeTypeId: node.nodeTypeId, dispatch,
  });

  return (
    <div role="toolbar" aria-label="Selected node" className="flex items-center gap-2">
      <button
        type="button"
        title="Open node details"
        aria-label={`Open node details: ${node.title || "Node"}`}
        className="max-w-[10rem] truncate rounded px-2 py-1 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--hover)]"
        onClick={() => {
          dispatch({ type: "POPUP_CLOSED", pinId: node.id });
          dispatch({ type: "SIDEBAR_OPENED", pinId: node.id });
        }}
      >
        {node.title || "Node"}
      </button>
      <span
        aria-hidden="true"
        className="h-4 w-px shrink-0 bg-[var(--border-subtle)]"
      />
      <span className="shrink-0 text-[11px] text-[var(--text-secondary)]">
        Category
      </span>
      <fieldset
        disabled={disabled}
        title={`Change category for ${node.title || "this node"}`}
        className="m-0 min-w-0 border-0 p-0 disabled:opacity-60"
      >
        <NodeDock
          templates={templates}
          fallbackNodeTypes={nodeTypes}
          selectedTemplateId={templateId}
          selectedNodeTypeId={node.nodeTypeId ?? null}
          onTemplateChange={setBrowsedTemplateId}
          onNodeTypeChange={changeCategory}
          resetCategoryOnTemplateChange={false}
          visibleTileLimit={visibleTileLimit}
          placement="command-bar"
        />
      </fieldset>
    </div>
  );
}
