import type { NodeRecord } from "@/lib/walkthroughs";
import type { PinLayerState } from "./pin-state";

/** Prefix for client ids given to a node before the server confirms it. */
export const OPTIMISTIC_NODE_ID_PREFIX = "optimistic-";

export function isOptimisticNodeId(nodeId: string): boolean {
  return nodeId.startsWith(OPTIMISTIC_NODE_ID_PREFIX);
}

type OptimisticNodeConfirmation = Pick<
  PinLayerState,
  | "optimisticNodes"
  | "optimisticTitles"
  | "openPopupIds"
  | "selectedPinId"
  | "selectedPinIds"
  | "freshNodeId"
>;

export function confirmOptimisticNode(
  state: OptimisticNodeConfirmation,
  tempId: string,
  node: NodeRecord,
): OptimisticNodeConfirmation {
  const pendingTitle = state.optimisticTitles.get(tempId);
  const popupWasTemp = state.openPopupIds.has(tempId);
  const selectedWasTemp = state.selectedPinId === tempId;
  const confirmedNode =
    pendingTitle !== undefined
      ? { ...node, title: pendingTitle }
      : node;

  const optimisticNodes = new Map(state.optimisticNodes);
  optimisticNodes.delete(tempId);
  optimisticNodes.set(node.id, confirmedNode);

  const optimisticTitles = new Map(state.optimisticTitles);
  optimisticTitles.delete(tempId);
  if (pendingTitle !== undefined) optimisticTitles.set(node.id, pendingTitle);

  const selectedPinIds = new Set(state.selectedPinIds);
  selectedPinIds.delete(tempId);
  selectedPinIds.add(node.id);

  return {
    optimisticNodes,
    optimisticTitles,
    openPopupIds: popupWasTemp ? new Set<string>([node.id]) : state.openPopupIds,
    selectedPinId: selectedWasTemp ? node.id : state.selectedPinId,
    selectedPinIds: selectedWasTemp ? selectedPinIds : state.selectedPinIds,
    freshNodeId: state.freshNodeId === tempId ? node.id : state.freshNodeId,
  };
}

export function removeOptimisticNode(
  state: Pick<
    PinLayerState,
    "optimisticNodes" | "openPopupIds" | "selectedPinId" | "selectedPinIds" | "freshNodeId"
  >,
  nodeId: string,
): Pick<
  PinLayerState,
  "optimisticNodes" | "openPopupIds" | "selectedPinId" | "selectedPinIds" | "freshNodeId"
> {
  const optimisticNodes = new Map(state.optimisticNodes);
  optimisticNodes.delete(nodeId);

  const openPopupIds = new Set(state.openPopupIds);
  openPopupIds.delete(nodeId);

  const selectedPinIds = new Set(state.selectedPinIds);
  selectedPinIds.delete(nodeId);

  return {
    optimisticNodes,
    openPopupIds,
    selectedPinId: state.selectedPinId === nodeId ? null : state.selectedPinId,
    selectedPinIds,
    freshNodeId: state.freshNodeId === nodeId ? null : state.freshNodeId,
  };
}
