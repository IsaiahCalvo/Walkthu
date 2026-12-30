import { playExitCopy } from "@/lib/exit-copy";

const CARDS = ":is(.rail-flyout, .pinned-dock-menu, .stamp-card):not([data-exit-copy])";

type Installed = Document & { __walkthruRailFlyoutExit?: boolean };

/**
 * The cards that fly out of a rail (Toolbars, Page grid, Paper, Thin PDF
 * lines), the pinned bar's menus and the Stamp card are dropped from the page by
 * their caller, so they went in one frame. In Survey one watcher at the app root gives
 * them the menu's exit (src/utils/menuExitWatcher.js); this is Walkthru's.
 */
export function installRailFlyoutExit(doc: Document | undefined) {
  const d = doc as Installed | undefined;
  if (!d?.body || typeof MutationObserver === "undefined" || d.__walkthruRailFlyoutExit) return;
  d.__walkthruRailFlyoutExit = true;
  new MutationObserver((records) => {
    for (const { removedNodes, target, nextSibling } of records) {
      for (const node of removedNodes) {
        if (!(node instanceof HTMLElement) || node.isConnected || !node.matches(CARDS)) continue;
        // With its button gone too, the card goes with it.
        if (!target.isConnected) continue;
        playExitCopy(node, "menu", { parent: target, next: nextSibling })?.setAttribute("data-menu-motion", "fade");
      }
    }
  }).observe(d.body, { childList: true, subtree: true });
}
