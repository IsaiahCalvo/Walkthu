// Walkthru's types for Survey's selectModes.js (copied byte for byte by scripts/sync-survey-viewer.mjs).
export type PressTarget = "selection" | "text" | "mark" | "empty";
export type PressAnswer = {
  drag: "manipulate" | "box-select" | "pan" | "draw" | "erase" | "place" | "none";
  click: "keep" | "select" | "add" | "deselect" | "new-text" | "tool";
  clearsSelection: boolean;
};
export function canToolPickMark(tool: string, markGroup: string | null): boolean;
export function canToolPickAnyGroup(tool: string): boolean;
export function canToolGrabSelection(tool: string, selectedMarkGroups?: Iterable<string | null>): boolean;
export function resolveToolPress(press: {
  tool: string;
  target?: PressTarget;
  markGroup?: string | null;
  hasSelection?: boolean;
  shiftKey?: boolean;
  measuresFromEnd?: boolean;
}): PressAnswer;
export function resolveTextDoubleClick(press: {
  tool: string;
  wasSelected?: boolean;
  pointerType?: string;
}): "edit" | "select" | "tool";
export function getToolSwitchSelectionClearReason(previousTool: string, nextTool: string): string | null;
