import type { CanvasMenuAction } from "./canvas-context-menu";
import { shortcutModifier } from "./stroke-layer/mark-clipboard";

type Edit = { disabled?: boolean; run: () => void };

/** Survey's icon row over a mark's menu, the same for drawn marks and the PDF's own. */
export function quickEditActions(edits: {
  duplicate: Edit;
  cut: Edit;
  copy: Edit;
  paste: Edit;
  remove: Edit;
}): CanvasMenuAction[] {
  const mod = shortcutModifier();
  const row = (label: string, icon: CanvasMenuAction["icon"], shortcut: string, edit: Edit): CanvasMenuAction => ({
    label,
    icon,
    shortcut,
    disabled: edit.disabled,
    onSelect: edit.run,
  });
  return [
    row("Duplicate", "duplicate", mod + "D", edits.duplicate),
    row("Cut", "cut", mod + "X", edits.cut),
    row("Copy", "copy", mod + "C", edits.copy),
    row("Paste", "paste", mod + "V", edits.paste),
    { ...row("Delete", "trash", "Delete", edits.remove), destructive: true },
  ];
}
