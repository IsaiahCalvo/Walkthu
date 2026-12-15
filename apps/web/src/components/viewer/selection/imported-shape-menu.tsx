import { CanvasContextMenu, type CanvasMenuItem } from "../canvas-context-menu";
import { IMPORTED_PASTE_HINT, shortcutModifier } from "../stroke-layer/mark-clipboard";
import { movedImportedOrder, type ImportedShapeMove } from "@/lib/imported-shape-order";

export type ImportedShapeCommand = "duplicate" | "cut" | "copy" | "paste" | "delete" | "lock";

export function ImportedShapeMenu({x, y, touch, locked, canPaste, stack, index, onCommand, onArrange, onColour, onComment, selectionTarget, onClose}: {
  x: number; y: number; touch: boolean; locked: boolean; canPaste: boolean;
  /** A phone: the quick bar has no colour discs, so the menu offers them. */
  onColour?: () => void;
  onComment?: () => void;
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
  return <CanvasContextMenu x={x} y={y} touch={touch} label="Annotation actions" groupLabel={IMPORTED_PASTE_HINT} selectionTarget={selectionTarget} onClose={onClose} items={[
    { label: "Duplicate", icon: "copy", shortcut: mod + "D", onSelect: () => onCommand("duplicate") },
    { label: "Cut", icon: "cut", shortcut: mod + "X", disabled: locked, onSelect: () => onCommand("cut") },
    { label: "Copy", icon: "copy", shortcut: mod + "C", onSelect: () => onCommand("copy") },
    { label: "Paste", icon: "paste", shortcut: mod + "V", disabled: !canPaste, onSelect: () => onCommand("paste") },
    { label: "Delete", icon: "trash", shortcut: "Del", destructive: true, disabled: locked, onSelect: () => onCommand("delete") },
    "separator",
    ...(onColour ? [{ label: "Color…", disabled: locked, onSelect: onColour }] : []),
    { label: locked ? "Unlock" : "Lock", icon: locked ? "unlock" : "lock", onSelect: () => onCommand("lock") },
    { label: "Arrange", icon: "bringFront", submenu: [
      move("Bring to front", "front", mod + "Shift+]"), move("Bring forward", "forward", mod + "]"),
      move("Send backward", "backward", mod + "["), move("Send to back", "back", mod + "Shift+["),
    ] },
    ...(onComment ? ["separator" as const, { label: "Comment", icon: "comment" as const, onSelect: onComment }] : []),
  ]} />;
}
