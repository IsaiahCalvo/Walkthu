/**
 * Each open drawing tab keeps its own viewer mounted (tab-shell.tsx), and its
 * right rail and pin sidebar tell the canvas, the slots and the floating
 * chrome how much room they take through two CSS variables,
 * --notes-rail-width and --pin-sidebar-width. Those variables live on the
 * viewer's own root ([data-viewer-scope]), never on <html>: one tab opening
 * or closing a panel, or unmounting, must not move another tab's canvas.
 * Everything that reads them sits inside that root, portals included (their
 * targets are in the viewer).
 */
export const VIEWER_SCOPE_ATTR = "data-viewer-scope";

/** The viewer root that holds `node`, or <html> outside a viewer. */
export function viewerScopeFor(node: Element | null | undefined): HTMLElement | null {
  if (typeof document === "undefined") return null;
  return node?.closest<HTMLElement>(`[${VIEWER_SCOPE_ATTR}]`) ?? document.documentElement;
}

/** The viewer root that holds the element with this id (a portal target). */
export function viewerScopeForId(id: string): HTMLElement | null {
  if (typeof document === "undefined") return null;
  return viewerScopeFor(document.getElementById(id));
}
