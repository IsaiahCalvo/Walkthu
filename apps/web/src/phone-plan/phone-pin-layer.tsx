"use client";

// Nodes on the phone plan page (KAL-953 step 2): Walkthru's own PinOverlay
// on each engine page box, with the pin state PinLayer keeps, and nothing
// else of PinLayer. The Node pop-up, side panel, media and notes are native
// on the phone, so a tap on a Node tells native (node.tap) instead of
// opening the web pop-up; placing, moving and erasing save through native
// (the node-actions shim).

import { useCallback, useEffect, useMemo, type Dispatch } from "react";
import type { NodeRecord, NodeTypeRecord } from "@/lib/walkthroughs";
import { PinOverlay } from "@/components/viewer/pin-layer/pin-overlay";
import { PortalToPageWrapper } from "@/components/viewer/pin-layer/page-wrapper-portal";
import { usePinReducer, type PinLayerAction } from "@/components/viewer/pin-layer/pin-state";
import {
  bucketPinLayerNodesByPage,
  getPinLayerPageNodes,
  mapNodeTypesById,
  mergeEffectiveNodes,
} from "@/components/viewer/pin-layer/pin-layer-model";
import { nextDefaultNodeTitle } from "@/components/viewer/pin-layer/node-default-title";
import { usePinElementRegistry } from "@/components/viewer/pin-layer/use-pin-element-registry";
import { useNodeHistoryHandler } from "@/components/viewer/pin-layer/use-node-history";
import {
  useAnnotationSelectionChangedEvent,
  useDirectMarkSelection,
} from "@/components/viewer/pin-layer/use-pin-layer-selection-events";
import type { ToolId } from "@/components/viewer/viewer-toolbar";
import { deleteNodeAction } from "@/app/actions/node-actions";
import type { PhonePlanBridge } from "./bridge";

export type PhonePinPage = { floorId: string; pageIndex: number };

/**
 * The pin actions the phone page answers itself: a pop-up asked for is a
 * Node tap for native (the Node sheet), and stays a selection here.
 */
export function phonePinAction(
  action: PinLayerAction,
  tap: (nodeId: string) => void,
): PinLayerAction | null {
  if (action.type === "POPUP_OPENED") {
    if (!action.pinId.startsWith("optimistic-")) tap(action.pinId);
    return { type: "PIN_SELECTED", pinId: action.pinId };
  }
  // Native selects a Node it has just saved (node.place); the web pop-up never opens.
  if (action.type === "PIN_CREATED_OPEN_POPUP") return null;
  if (action.type === "SIDEBAR_OPENED" || action.type === "AUDIO_MODAL_OPENED") return null;
  return action;
}

export function PhonePinLayer({
  walkthroughId,
  pages,
  nodes,
  nodeTypes,
  selectedNodeTypeId,
  selectedNodeId,
  activeTool,
  zoom,
  bridge,
}: {
  walkthroughId: string;
  pages: readonly PhonePinPage[];
  nodes: readonly NodeRecord[];
  nodeTypes: readonly NodeTypeRecord[];
  selectedNodeTypeId: string | null;
  selectedNodeId: string | null;
  activeTool: ToolId;
  zoom: number;
  bridge: PhonePlanBridge;
}) {
  const [state, rawDispatch] = usePinReducer();
  const { onPinMount } = usePinElementRegistry();
  const dispatch = useCallback<Dispatch<PinLayerAction>>(
    (action) => {
      const next = phonePinAction(action, (nodeId) => bridge.send("node.tap", { nodeId }));
      if (next) rawDispatch(next);
    },
    [bridge, rawDispatch],
  );
  useNodeHistoryHandler({ walkthroughId, dispatch });
  // The pick of drawn marks is shared with the stroke layer, as PinLayer's
  // is: a tap on bare paper clears it and a box or lasso sets it.
  useDirectMarkSelection(rawDispatch);
  useAnnotationSelectionChangedEvent(state.selectedAnnotationIds);

  useEffect(() => {
    rawDispatch({ type: "TOOL_CHANGED", tool: activeTool });
  }, [activeTool, rawDispatch]);

  // Native's selection (the Node sheet it has open) shows on the plan.
  useEffect(() => {
    if (selectedNodeId) rawDispatch({ type: "PIN_SELECTED", pinId: selectedNodeId });
    else rawDispatch({ type: "PIN_DESELECTED" });
  }, [rawDispatch, selectedNodeId]);

  const effectiveNodes = useMemo(
    () =>
      mergeEffectiveNodes({
        nodes,
        optimisticNodes: state.optimisticNodes,
        optimisticTitles: state.optimisticTitles,
        optimisticNodeTypeIds: state.optimisticNodeTypeIds,
        deletedNodeIds: state.deletedNodeIds,
      }),
    [nodes, state.optimisticNodes, state.optimisticTitles, state.optimisticNodeTypeIds, state.deletedNodeIds],
  );
  const nodesByPage = useMemo(() => bucketPinLayerNodesByPage(effectiveNodes), [effectiveNodes]);
  const nextNodeTitle = useMemo(() => nextDefaultNodeTitle(effectiveNodes), [effectiveNodes]);
  const nodeTypeById = useMemo(() => mapNodeTypesById(nodeTypes), [nodeTypes]);
  const overlayState = useMemo(
    () => ({
      activeTool: state.activeTool,
      dragPinId: state.dragPinId,
      openPopupIds: state.openPopupIds,
      optimisticPositions: state.optimisticPositions,
      playbackHighlightedNodeId: state.playbackHighlightedNodeId,
      selectedPinIds: state.selectedPinIds,
    }),
    [
      state.activeTool,
      state.dragPinId,
      state.openPopupIds,
      state.optimisticPositions,
      state.playbackHighlightedNodeId,
      state.selectedPinIds,
    ],
  );

  // The eraser on a Node: native decides (it asks first when the Node has
  // photos, notes or audio) and answers whether it went.
  const handleEraserClick = useCallback(
    (pinId: string) => {
      void deleteNodeAction({ nodeId: pinId }).then((result) => {
        if (result.ok) rawDispatch({ type: "NODE_DELETED", nodeId: pinId });
      });
    },
    [rawDispatch],
  );

  return (
    <>
      {pages.map(({ floorId, pageIndex }) => (
        <PortalToPageWrapper key={`${floorId}:${pageIndex}`} floorId={floorId} pageIndex={pageIndex}>
          <PinOverlay
            walkthroughId={walkthroughId}
            floorId={floorId}
            pageIndex={pageIndex}
            nodes={getPinLayerPageNodes(nodesByPage, { floorId, pageIndex })}
            allNodeCount={effectiveNodes.length}
            nextNodeTitle={nextNodeTitle}
            overlayState={overlayState}
            dispatch={dispatch}
            selectedNodeTypeId={selectedNodeTypeId}
            nodeTypeById={nodeTypeById}
            onPinMount={onPinMount}
            onEraserClick={handleEraserClick}
            zoom={zoom}
          />
        </PortalToPageWrapper>
      ))}
    </>
  );
}
