import type { TabId } from "./tab-state";

export function closeTabAndViewer({
  tabs,
  activeIndex,
  closingIndex,
  closeTab,
  closeWalkthroughViewer,
  activateHome,
  activateWalkthrough,
}: {
  tabs: TabId[];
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
      ? (tabs[closingIndex - 1] ?? tabs[closingIndex + 1] ?? null)
      : null;

  closeTab(closingIndex);
  closeWalkthroughViewer(closingTab.walkthroughId);

  if (fallbackTab?.kind === "home") {
    activateHome();
  } else if (fallbackTab?.kind === "walkthrough") {
    activateWalkthrough(fallbackTab.walkthroughId);
  }
}
