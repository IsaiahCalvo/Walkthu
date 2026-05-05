"use client";

import type { TabId } from "./tab-state";

type Props = {
  tab: TabId;
  isActive: boolean;
  onActivate: () => void;
  onClose?: () => void;
};

export function TabPill({ tab, isActive, onActivate, onClose }: Props) {
  const baseClasses =
    "relative flex h-10 min-w-0 items-center gap-2 px-3 text-[12px] font-medium truncate transition-colors";
  const activeClasses = isActive
    ? "bg-[var(--bg-tab-active)] text-[var(--text-primary)] border-b-2 border-[var(--accent)]"
    : "bg-[var(--bg-chrome)] text-[var(--text-muted)] hover:bg-[var(--bg-elev-1)] hover:text-[var(--text-secondary)] border-r border-[var(--border-1)]";

  switch (tab.kind) {
    case "home":
      return (
        <button
          type="button"
          data-testid="tab-pill-home"
          data-active={isActive}
          onClick={onActivate}
          className={`${baseClasses} ${activeClasses} w-[88px]`}
          aria-label="Home tab"
        >
          <span className="text-[13px]" aria-hidden="true">
            ⌂
          </span>
          <span>Home</span>
        </button>
      );

    case "walkthrough":
      return (
        <div
          data-testid="tab-pill-walkthrough"
          data-walkthrough-id={tab.walkthroughId}
          data-active={isActive}
          className={`${baseClasses} ${activeClasses} group w-[200px]`}
        >
          <button
            type="button"
            onClick={onActivate}
            className="min-w-0 flex-1 text-left truncate"
          >
            {tab.name || "Walkthrough"}
          </button>
          {onClose ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onClose();
              }}
              aria-label="Close tab"
              className={`shrink-0 rounded-[2px] px-1 text-[var(--text-muted)] transition-opacity hover:bg-[var(--bg-elev-2)] hover:text-[var(--text-primary)] ${
                isActive ? "opacity-100" : "opacity-0 group-hover:opacity-100"
              }`}
            >
              ×
            </button>
          ) : null}
        </div>
      );

    default: {
      const _exhaustive: never = tab;
      throw new RangeError(
        `Unknown tab kind: ${JSON.stringify(_exhaustive)}`,
      );
    }
  }
}
