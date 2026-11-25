import type { NodeRecord } from "@/lib/walkthroughs";
import type { PinLayerState } from "./pin-state";

type OptimisticNodeConfirmation = Pick<
  PinLayerState,
  | "optimisticNodes"
  | "optimisticTitles"
  | "openPopupIds"
  | "selectedPinId"
  | "selectedPinIds"
  | "freshNodeId"
  | "popupKeys"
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

  let popupKeys = state.popupKeys;
  if (popupWasTemp) {
    const keys = new Map(popupKeys ?? []);
    keys.set(node.id, popupKeys?.get(tempId) ?? tempId);
    keys.delete(tempId);
    popupKeys = keys;
  }

  return {
    optimisticNodes,
    optimisticTitles,
    popupKeys,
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
