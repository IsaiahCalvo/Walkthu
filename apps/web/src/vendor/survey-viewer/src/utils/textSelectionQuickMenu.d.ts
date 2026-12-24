// Walkthru's types for Survey's textSelectionQuickMenu.js (copied byte for byte by scripts/sync-survey-viewer.mjs).
type Box = { left: number; top: number; right: number; bottom: number };
type ClientBox = Box | { left: number; top: number; width: number; height: number };
export const TEXT_SELECTION_QUICK_MENU_MARKS: ReadonlyArray<{
  id: "highlight" | "underline" | "squiggly" | "strikeout";
  label: string;
  icon: string;
}>;
export function unionClientRects(rects: Iterable<ClientBox> | null | undefined): Box | null;
export function computeTextSelectionQuickMenuPosition(args: {
  selectionRect: Box | null;
  bounds: Box | null;
  menuWidth: number;
  menuHeight: number;
  pointer?: "fine" | "coarse";
  margin?: number;
}): { left: number; top: number; placement: "above" | "below" | "pinned"; coversSelection: boolean } | null;
export function copyTextSelection(text: string): Promise<boolean>;
