"use client";
import { useReducer, type Dispatch } from "react";
import type { ToolId } from "../viewer-toolbar";

export type PinLayerState = {
  selectedPinId: string | null;
  openPopupIds: ReadonlySet<string>;     // Plan 05 dispatches POPUP_OPENED/CLOSED
  drawerOpen: boolean;                   // Plan 07 dispatches DRAWER_TOGGLED
  sidebarPinId: string | null;           // Plan 07: per-pin expanded sidebar; mutex with drawer (D-35)
  activeTool: ToolId;
  dragPinId: string | null;
  freshNodeId: string | null;            // Plan 05 reads to auto-open popup on D-04
  deleteDialogPinId: string | null;      // Plan 06: smart-delete confirm dialog target
  audioModalPinId: string | null;        // Plan 08: audio-attach modal target pin
};

export type PinLayerAction =
  | { type: "PIN_SELECTED"; pinId: string }
  | { type: "PIN_DESELECTED" }
  | { type: "DRAG_STARTED"; pinId: string }
  | { type: "DRAG_ENDED" }
  | { type: "TOOL_CHANGED"; tool: ToolId }
  // Plan 05 actions — declared here to keep the reducer single-source-of-truth:
  | { type: "POPUP_OPENED"; pinId: string; multi?: boolean }
  | { type: "POPUP_CLOSED"; pinId: string }
  | { type: "POPUPS_ALL_CLOSED" }
  | { type: "PIN_CREATED_OPEN_POPUP"; nodeId: string }
  | { type: "FRESH_NODE_CONSUMED" }
  // Plan 06 actions:
  | { type: "DELETE_DIALOG_OPENED"; pinId: string }
  | { type: "DELETE_DIALOG_CLOSED" }
  // Plan 07 actions:
  | { type: "DRAWER_TOGGLED"; force?: boolean }
  | { type: "SIDEBAR_OPENED"; pinId: string }
  | { type: "SIDEBAR_CLOSED" }
  // Plan 08 actions:
  | { type: "AUDIO_MODAL_OPENED"; pinId: string }
  | { type: "AUDIO_MODAL_CLOSED" };

export const INITIAL_PIN_STATE: PinLayerState = {
  selectedPinId: null,
  openPopupIds: new Set<string>(),
  drawerOpen: false,
  sidebarPinId: null,
  activeTool: "select",
  dragPinId: null,
  freshNodeId: null,
  deleteDialogPinId: null,
  audioModalPinId: null,
};

export function pinReducer(state: PinLayerState, action: PinLayerAction): PinLayerState {
  switch (action.type) {
    case "PIN_SELECTED":
      return { ...state, selectedPinId: action.pinId };
    case "PIN_DESELECTED":
      // D-23: empty-canvas click clears selection but does NOT close sidebar/drawer here;
      // popup-close is dispatched separately by Plan 05's overlay handler via POPUPS_ALL_CLOSED.
      return { ...state, selectedPinId: null };
    case "DRAG_STARTED":
      return { ...state, dragPinId: action.pinId, selectedPinId: action.pinId };
    case "DRAG_ENDED":
      return { ...state, dragPinId: null };
    case "TOOL_CHANGED":
      return { ...state, activeTool: action.tool };
    case "POPUP_OPENED": {
      const next = new Set(state.openPopupIds);
      if (!action.multi) next.clear();   // D-16 default: non-shift closes others
      next.add(action.pinId);
      return { ...state, openPopupIds: next, selectedPinId: action.pinId };
    }
    case "POPUP_CLOSED": {
      const next = new Set(state.openPopupIds);
      next.delete(action.pinId);
      return { ...state, openPopupIds: next };
    }
    case "POPUPS_ALL_CLOSED":
      return { ...state, openPopupIds: new Set<string>() };
    case "PIN_CREATED_OPEN_POPUP": {
      const next = new Set<string>([action.nodeId]);   // D-04: closes other popups
      return { ...state, openPopupIds: next, selectedPinId: action.nodeId, freshNodeId: action.nodeId };
    }
    case "FRESH_NODE_CONSUMED":
      return { ...state, freshNodeId: null };
    case "DRAWER_TOGGLED": {
      const next = action.force !== undefined ? action.force : !state.drawerOpen;
      // D-35 mutex: opening the drawer closes the sidebar.
      return { ...state, drawerOpen: next, sidebarPinId: next ? null : state.sidebarPinId };
    }
    case "SIDEBAR_OPENED":
      // D-35 mutex: opening the sidebar closes the drawer.
      return { ...state, sidebarPinId: action.pinId, drawerOpen: false };
    case "SIDEBAR_CLOSED":
      return { ...state, sidebarPinId: null };
    case "DELETE_DIALOG_OPENED":
      return { ...state, deleteDialogPinId: action.pinId };
    case "DELETE_DIALOG_CLOSED":
      return { ...state, deleteDialogPinId: null };
    case "AUDIO_MODAL_OPENED":
      return { ...state, audioModalPinId: action.pinId };
    case "AUDIO_MODAL_CLOSED":
      return { ...state, audioModalPinId: null };
    default:
      return state;
  }
}

export function usePinReducer(): [PinLayerState, Dispatch<PinLayerAction>] {
  return useReducer(pinReducer, INITIAL_PIN_STATE);
}
