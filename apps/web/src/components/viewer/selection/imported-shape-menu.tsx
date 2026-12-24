import { CanvasContextMenu, type CanvasMenuItem } from "../canvas-context-menu";
import { quickEditActions } from "../quick-edit-actions";
import { IMPORTED_PASTE_HINT, shortcutModifier } from "../stroke-layer/mark-clipboard";
import { movedImportedOrder, type ImportedShapeMove } from "@/lib/imported-shape-order";

export type ImportedShapeCommand = "duplicate" | "cut" | "copy" | "paste" | "delete" | "lock";

export function ImportedShapeMenu({x, y, touch, locked, canPaste, stack, index, onCommand, onArrange, onColour, onComment, onProperties, selectionTarget, onClose}: {
  x: number; y: number; touch: boolean; locked: boolean; canPaste: boolean;
  /** A phone: the quick bar has no colour discs, so the menu offers them. */
  onColour?: () => void;
  onComment?: () => void;
  /** A phone: the quick bar has no "Expand menu". */
  onProperties?: () => void;
  stack: Parameters<typeof movedImportedOrder>[0]; index: number;
  onCommand: (command: ImportedShapeCommand) => void;
  onArrange: (direction: ImportedShapeMove) => void;
  selectionTarget: () => Element | null;
  onClose: () => void;
}) {
  const mod = shortcutModifier();
  const move = (label: string, action: ImportedShapeMove, shortcut: string): CanvasMenuItem => {
    const rank = movedImportedOrder(stack, index, action);
    return {label, shortcut, disabled: locked || rank === null, onSelect: () => { if (rank !== null) onArrange(action); }};
  };
  return <CanvasContextMenu x={x} y={y} touch={touch} label="Annotation actions" groupLabel={IMPORTED_PASTE_HINT} selectionTarget={selectionTarget} onClose={onClose} quickActions={quickEditActions({
    duplicate: { run: () => onCommand("duplicate") },
    cut: { disabled: locked, run: () => onCommand("cut") },
    copy: { run: () => onCommand("copy") },
    paste: { disabled: !canPaste, run: () => onCommand("paste") },
    remove: { disabled: locked, run: () => onCommand("delete") },
  })} items={[
    ...(onColour ? [{ label: "Color…", disabled: locked, onSelect: onColour }] : []),
    ...(onComment ? [{ label: "Comment", icon: "comment" as const, onSelect: onComment }] : []),
    { label: locked ? "Unlock" : "Lock", icon: "lock", onSelect: () => onCommand("lock") },
    { label: "Arrange", icon: "layers", submenu: [
      move("Bring to front", "front", mod + "Shift+]"), move("Bring forward", "forward", mod + "]"),
      move("Send backward", "backward", mod + "["), move("Send to back", "back", mod + "Shift+["),
    ] },
    ...(onProperties ? [{ label: "Properties", icon: "expandMenu" as const, onSelect: onProperties }] : []),
  ]} />;
}
