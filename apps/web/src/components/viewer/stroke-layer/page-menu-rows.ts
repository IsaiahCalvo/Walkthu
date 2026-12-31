import type { CanvasMenuItem } from "../canvas-context-menu";
import type { SheetPageActions } from "../floor-rail-sheets-panel";

/**
 * The right-click menu on bare page, in Survey's order and words
 * (src/sidebar/pageMenuItems.js, nestPageMenuItems):
 *   Paste, Paste in place, Select all ›, Unlock all, Set page scale
 *   ──
 *   Insert page ›   Copy or move page ›   Rotate page ›
 *   ──
 *   Delete page
 * Survey's rows for things Walkthru can't do are left out: mirroring.
 */
export function pageMenuRows({
  pageKey,
  pageNumber,
  pageActions,
  paste,
  canPasteInPlace,
  hasMarks,
  hasLocked,
  onPasteInPlace,
  onSelectMarks,
  onSelectText,
  onUnlockAll,
  onSetScale,
  onPickBlankSize,
  onPickTemplate,
}: {
  pageKey: string;
  /** The page's place in the document, from 1. */
  pageNumber: number;
  pageActions?: SheetPageActions;
  /** Null when nothing is copied: Survey shows no Paste row then. */
  paste: { disabled: boolean; run: () => void } | null;
  canPasteInPlace: boolean;
  hasMarks: boolean;
  hasLocked: boolean;
  onPasteInPlace: () => void;
  onSelectMarks: () => void;
  onSelectText: () => void;
  onUnlockAll: () => void;
  onSetScale: () => void;
  onPickBlankSize: () => void;
  onPickTemplate: () => void;
}): CanvasMenuItem[] {
  const rows: CanvasMenuItem[] = [
    ...(paste
      ? [{ label: "Paste", icon: "paste" as const, disabled: paste.disabled, onSelect: paste.run }]
      : []),
    { label: "Paste in place", icon: "paste", disabled: !canPasteInPlace, onSelect: onPasteInPlace },
    {
      label: "Select all",
      icon: "selectGroup",
      submenu: [
        { label: "Marks on this page", icon: "selectGroup", disabled: !hasMarks, onSelect: onSelectMarks },
        { label: "Text on this page", icon: "textSelect", onSelect: onSelectText },
      ],
    },
    { label: "Unlock all", icon: "lock", disabled: !hasLocked, onSelect: onUnlockAll },
    { label: "Set page scale", icon: "measureScale", onSelect: onSetScale },
  ];
  if (!pageActions) return rows;
  const busy = Boolean(pageActions.pending);
  const { onRotatePage, onCopyPage, onInsertBlankPage, onStepPage, onDeletePages, visibleCount } = pageActions;
  const { pageClipboard, onCutPages, onCopyPages, onPastePages, onResetPage, isPageTurned } = pageActions;
  rows.push("separator");
  if (onInsertBlankPage) {
    rows.push({
      label: "Insert page",
      icon: "plus",
      submenu: [
        { label: "Blank page above", icon: "pageAbove", disabled: busy, onSelect: () => onInsertBlankPage(pageKey, "before") },
        { label: "Blank page below", icon: "pageBelow", disabled: busy, onSelect: () => onInsertBlankPage(pageKey, "after") },
        { label: "Blank page, pick size…", icon: "pageSize", disabled: busy, onSelect: onPickBlankSize },
        ...(pageActions.canInsertTemplatePage
          ? [{ label: "Template page below", icon: "pageTemplate" as const, disabled: busy, onSelect: onPickTemplate }]
          : []),
      ],
    });
  }
  // Pasting a cut page onto itself would do nothing.
  const cannotPaste =
    busy || !pageClipboard || (pageClipboard.type === "cut" && pageClipboard.keys.join() === pageKey);
  const copyOrMove: CanvasMenuItem[] = [
    ...(onCutPages && onCopyPages && onPastePages
      ? [
          { label: "Cut", icon: "cut" as const, disabled: busy, onSelect: () => onCutPages([pageKey]) },
          { label: "Copy", icon: "copy" as const, disabled: busy, onSelect: () => onCopyPages([pageKey]) },
          { label: "Paste above", icon: "paste" as const, disabled: cannotPaste, onSelect: () => void onPastePages(pageKey, "before") },
          { label: "Paste below", icon: "paste" as const, disabled: cannotPaste, onSelect: () => void onPastePages(pageKey, "after") },
        ]
      : []),
    ...(onCopyPage
      ? [{ label: "Duplicate", icon: "duplicate" as const, disabled: busy, onSelect: () => onCopyPage(pageKey) }]
      : []),
    ...(onStepPage
      ? [
          {
            label: "Move up",
            icon: "chevronUp" as const,
            disabled: busy || pageNumber <= 1,
            onSelect: () => onStepPage(pageKey, -1),
          },
          {
            label: "Move down",
            icon: "chevronDown" as const,
            disabled: busy || pageNumber >= (visibleCount ?? pageNumber),
            onSelect: () => onStepPage(pageKey, 1),
          },
        ]
      : []),
  ];
  if (copyOrMove.length > 0) rows.push({ label: "Copy or move page", icon: "copy", submenu: copyOrMove });
  if (onRotatePage) {
    rows.push({
      label: "Rotate page",
      icon: "rotateRight",
      submenu: [
        { label: "Rotate left", icon: "rotateLeft", disabled: busy, onSelect: () => onRotatePage(pageKey, -1) },
        { label: "Rotate right", icon: "rotateRight", disabled: busy, onSelect: () => onRotatePage(pageKey, 1) },
        ...(onResetPage
          ? [{ label: "Reset", icon: "reset" as const, disabled: busy || !isPageTurned?.(pageKey), onSelect: () => onResetPage(pageKey) }]
          : []),
      ],
    });
  }
  rows.push("separator", {
    label: "Delete page",
    icon: "trash",
    destructive: true,
    // A walkthrough keeps at least one page.
    disabled: busy || (visibleCount ?? 2) <= 1,
    onSelect: () => onDeletePages([pageKey]),
  });
  return rows;
}

/**
 * Picks every word on a page, once Text select has put its text layer up.
 * False when the page has no words (a scan or a photo).
 */
export async function selectPageText(pageKey: string, doc: Document = document): Promise<boolean> {
  // Two frames, as Survey, then a few more for a layer still being built.
  for (let frame = 0; frame < 30; frame += 1) {
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    if (frame < 1) continue;
    const box = doc.querySelector<HTMLElement>(`[data-page-key="${CSS.escape(pageKey)}"]`);
    const page = box?.closest<HTMLElement>(".survey-pdfjs-page-div") ?? box?.parentElement;
    const layer = page?.querySelector<HTMLElement>(".pdfjsTextLayer");
    if (!layer?.textContent?.trim()) continue;
    doc.defaultView?.getSelection()?.selectAllChildren(layer);
    return true;
  }
  return false;
}
