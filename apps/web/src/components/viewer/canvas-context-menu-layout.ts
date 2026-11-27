import type { CanvasMenuAction, CanvasMenuItem } from "./canvas-context-menu";

/** Survey src/utils/contextMenuLayout.js: Duplicate, Cut, Copy, Paste, Delete. */
export const QUICK_ACTION_LABELS = ["duplicate", "cut", "copy", "paste", "delete"] as const;

export type QuickActionLabel = (typeof QUICK_ACTION_LABELS)[number];

function isAction(item: CanvasMenuItem): item is CanvasMenuAction {
  return item !== "separator" && !("submenu" in item);
}

export function quickActionKind(label: string): QuickActionLabel | null {
  const text = label.trim().toLowerCase();
  for (const key of QUICK_ACTION_LABELS) {
    if (text === key || text.startsWith(`${key} `)) return key;
  }
  return null;
}

/**
 * Pull everyday actions into a top icon row, matching Survey's mark menu.
 * Returns null for short menus (the page, a vertex) that should stay a list.
 */
export function layoutMarkContextMenu(
  items: readonly CanvasMenuItem[],
): { quick: CanvasMenuAction[]; rows: CanvasMenuItem[] } | null {
  const actions = items.filter(isAction);
  const quick = QUICK_ACTION_LABELS.map((key) =>
    actions.find((item) => quickActionKind(item.label) === key),
  ).filter((item): item is CanvasMenuAction => Boolean(item));
  if (quick.length < 3) return null;

  const used = new Set(quick);
  const rows: CanvasMenuItem[] = [];
  for (const item of items) {
    if (item === "separator") {
      if (rows.length > 0 && rows[rows.length - 1] !== "separator") rows.push(item);
      continue;
    }
    if (isAction(item) && used.has(item)) continue;
    rows.push(item);
  }
  while (rows[0] === "separator") rows.shift();
  while (rows[rows.length - 1] === "separator") rows.pop();
  return { quick, rows };
}
