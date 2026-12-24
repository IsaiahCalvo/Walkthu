import type { TabId } from "./tab-state";

export function closeTabAndActivateFallback({
  tabs,
  activeIndex,
  closingIndex,
  closeTab,
  closeWalkthroughViewer,
  activateHome,
  activateWalkthrough,
}: {
  tabs: readonly TabId[];
  activeIndex: number;
  closingIndex: number;
  closeTab: (index: number) => void;
  closeWalkthroughViewer: (walkthroughId: string) => void;
  activateHome: () => void;
  activateWalkthrough: (walkthroughId: string) => void;
}) {
  const closingTab = tabs[closingIndex];
  if (!closingTab || closingTab.kind !== "walkthrough") return;

  const fallbackTab =
    closingIndex === activeIndex
      ? (tabs[closingIndex + 1] ?? tabs[closingIndex - 1] ?? null)
      : null;

  closeWalkthroughViewer(closingTab.walkthroughId);
  closeTab(closingIndex);

  if (fallbackTab?.kind === "home") {
    activateHome();
  } else if (fallbackTab?.kind === "walkthrough") {
    activateWalkthrough(fallbackTab.walkthroughId);
  }
}

/**
 * Closes several tabs at once (Close other tabs, Close all tabs). When the
 * open one goes too, the nearest tab left to its right takes over, else the
 * one to its left, else Home, as Survey's tab strip does.
 */
export function closeTabsAndActivateFallback({
  tabs,
  activeIndex,
  closingIds,
  closeTab,
  closeWalkthroughViewer,
  activateHome,
  activateWalkthrough,
}: {
  tabs: readonly TabId[];
  activeIndex: number;
  closingIds: readonly string[];
  closeTab: (index: number) => void;
  closeWalkthroughViewer: (walkthroughId: string) => void;
  activateHome: () => void;
  activateWalkthrough: (walkthroughId: string) => void;
}) {
  const closing = new Set(closingIds);
  const closes = (tab: TabId | undefined) => tab?.kind === "walkthrough" && closing.has(tab.walkthroughId);
  // From the right, so each index still names its tab.
  for (let index = tabs.length - 1; index > 0; index -= 1) {
    const tab = tabs[index];
    if (tab?.kind !== "walkthrough" || !closes(tab)) continue;
    closeWalkthroughViewer(tab.walkthroughId);
    closeTab(index);
  }
  if (!closes(tabs[activeIndex])) return;
  const next =
    tabs.slice(activeIndex + 1).find((tab) => !closes(tab)) ??
    tabs.slice(0, activeIndex).findLast((tab) => !closes(tab));
  if (next?.kind === "walkthrough") activateWalkthrough(next.walkthroughId);
  else activateHome();
}
