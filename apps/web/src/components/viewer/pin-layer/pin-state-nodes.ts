import type { NodeRecord } from "@/lib/walkthroughs";
import type { PinLayerState } from "./pin-state";
import { keepStandInLocation } from "./page-location-fields";

type OptimisticNodeConfirmation = Pick<
  PinLayerState,
  | "optimisticNodes"
  | "optimisticTitles"
  | "openPopupIds"
  | "selectedPinId"
  | "freshNodeId"
  | "popupKeys"
>;

export function confirmOptimisticNode(
  state: OptimisticNodeConfirmation,
  tempId: string,
  node: NodeRecord,
  sidebarPinId: string | null = null,
): OptimisticNodeConfirmation {
  const pendingTitle = state.optimisticTitles.get(tempId);
  const popupWasTemp = state.openPopupIds.has(tempId);
  const selectedWasTemp = state.selectedPinId === tempId;
  const saved = keepStandInLocation(state.optimisticNodes.get(tempId), node);
  const confirmedNode =
    pendingTitle !== undefined
      ? { ...saved, title: pendingTitle }
      : saved;

  const optimisticNodes = new Map(state.optimisticNodes);
  optimisticNodes.delete(tempId);
  optimisticNodes.set(node.id, confirmedNode);

  const optimisticTitles = new Map(state.optimisticTitles);
  optimisticTitles.delete(tempId);
  if (pendingTitle !== undefined) optimisticTitles.set(node.id, pendingTitle);

  let popupKeys = state.popupKeys;
  if (popupWasTemp || sidebarPinId === tempId) {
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
    freshNodeId: state.freshNodeId === tempId ? node.id : state.freshNodeId,
  };
}

type StandInWork = Pick<
  PinLayerState,
  | "optimisticPositions"
  | "optimisticNodeTypeIds"
  | "recentNoteText"
  | "pendingMediaUploads"
  | "selectedPinIds"
  | "sidebarPinId"
  | "audioModalPinId"
  | "dragPinId"
>;

/**
 * What was done to a Node before its save landed follows it to its saved id:
 * a move, a Category, notes, photos, its place in a pick, its side panel. A
 * Node moved while it was saving jumped back to where it was placed.
 */
export function carryStandInWork(state: StandInWork, tempId: string, nodeId: string): StandInWork {
  const move = <T,>(from: ReadonlyMap<string, T>): ReadonlyMap<string, T> => {
    if (!from.has(tempId)) return from;
    const next = new Map(from);
    next.set(nodeId, from.get(tempId) as T);
    next.delete(tempId);
    return next;
  };
  const rename = (id: string | null) => (id === tempId ? nodeId : id);
  return {
    optimisticPositions: move(state.optimisticPositions),
    optimisticNodeTypeIds: move(state.optimisticNodeTypeIds),
    recentNoteText: move(state.recentNoteText),
    pendingMediaUploads: move(state.pendingMediaUploads),
    selectedPinIds: state.selectedPinIds.has(tempId)
      ? new Set([...state.selectedPinIds].map((id) => (id === tempId ? nodeId : id)))
      : state.selectedPinIds,
    sidebarPinId: rename(state.sidebarPinId),
    audioModalPinId: rename(state.audioModalPinId),
    dragPinId: rename(state.dragPinId),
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
