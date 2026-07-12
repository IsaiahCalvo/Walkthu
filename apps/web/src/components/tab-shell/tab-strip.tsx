"use client";

import type { TabActions, TabId, TabState } from "./tab-state";
import { AvatarMenu } from "./avatar-menu";
import { TabPill } from "./tab-pill";

type Props = {
  state: TabState;
  actions: TabActions;
  user: { id: string; email: string | null; displayName: string | null };
  onActivateHome: () => void;
  onActivateWalkthrough: (walkthroughId: string, index: number) => void;
};

export function TabStrip({
  state,
  actions,
  user,
  onActivateHome,
  onActivateWalkthrough,
}: Props) {
  return (
    <div
      data-testid="tab-strip"
      className="viewer-editorial flex h-10 items-center justify-between border-b border-[var(--border-1)] bg-[var(--bg-chrome)] pr-3"
    >
      <div className="flex h-10 min-w-0 items-stretch overflow-x-auto">
        {state.tabs.map((tab, i) => {
          const isActive = i === state.activeIndex;
          const onActivate = () => {
            if (isActive) return;
            actions.setActive(i);
            switch (tab.kind) {
              case "home":
                onActivateHome();
                break;
              case "walkthrough":
                onActivateWalkthrough(tab.walkthroughId, i);
                break;
              default: {
                const _exhaustive: never = tab;
                throw new RangeError(
                  `Unknown tab kind: ${JSON.stringify(_exhaustive)}`,
                );
              }
            }
          };
          const onClose =
            tab.kind === "walkthrough"
              ? () => {
                  actions.closeTab(i);
                  // After closing, ensure the URL reflects the now-active tab.
                  // The tab-shell parent listens for state changes and pushes URLs.
                }
              : undefined;
          const key =
            tab.kind === "home"
              ? "home"
              : (tab as Extract<TabId, { kind: "walkthrough" }>).walkthroughId;
          return (
            <TabPill
              key={key}
              tab={tab}
              isActive={isActive}
              onActivate={onActivate}
              onClose={onClose}
            />
          );
        })}
      </div>
      <AvatarMenu user={user} />
    </div>
  );
}
