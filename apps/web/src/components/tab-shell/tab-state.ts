"use client";

import { useEffect, useState } from "react";

export const STORAGE_KEY = "walkthrough.openTabIds.v1" as const;

export type TabId =
  | { kind: "home" }
  | { kind: "walkthrough"; walkthroughId: string; name: string };

export type TabState = {
  tabs: TabId[];
  activeIndex: number;
};

export type TabActions = {
  openWalkthrough(walkthroughId: string, name: string): void;
  closeTab(index: number): void;
  setActive(index: number): void;
};

const HOME_ONLY: TabId[] = [{ kind: "home" }];

export function loadTabsFromStorage(): TabId[] {
  if (typeof window === "undefined") return [...HOME_ONLY];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [...HOME_ONLY];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [...HOME_ONLY];
    const out: TabId[] = [];
    let homeSeen = false;
    for (const t of parsed) {
      if (!t || typeof t !== "object" || !("kind" in t)) continue;
      const tab = t as { kind: string; walkthroughId?: string; name?: string };
      switch (tab.kind) {
        case "home":
          if (!homeSeen) {
            out.unshift({ kind: "home" });
            homeSeen = true;
          }
          break;
        case "walkthrough":
          if (
            typeof tab.walkthroughId === "string" &&
            tab.walkthroughId.length > 0
          ) {
            out.push({
              kind: "walkthrough",
              walkthroughId: tab.walkthroughId,
              name: typeof tab.name === "string" ? tab.name : "Walkthrough",
            });
          }
          break;
        default:
          // Phase 1 anti-pattern: literal-union switch needs a runtime default arm.
          // Unknown kinds (e.g. from a future version) are silently dropped here —
          // the storage key is versioned (v1) so a real schema bump uses a new key.
          continue;
      }
    }
    if (!homeSeen) out.unshift({ kind: "home" });
    return out.length ? out : [...HOME_ONLY];
  } catch {
    // Pitfall 9: corrupted JSON → fall back to home-only.
    return [...HOME_ONLY];
  }
}

function persist(tabs: TabId[]) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(tabs));
  } catch {
    // private mode / quota — ignore
  }
}

export type UseTabStateReturn = TabState &
  TabActions & {
    showRestorePrompt: boolean;
    restoreTabCount: number;
    acceptRestore(): void;
    declineRestore(): void;
  };

export function useTabState(initialTabs: TabId[]): UseTabStateReturn {
  // Determine restore-prompt visibility: only when initial load contains
  // ≥ 1 walkthrough tab (D-03). Home-only sessions skip the prompt.
  const initialWalkthroughCount = initialTabs.filter(
    (t) => t.kind === "walkthrough",
  ).length;
  const [showRestorePrompt, setShowRestorePrompt] = useState(
    initialWalkthroughCount >= 1,
  );
  const [restoreCandidate] = useState<TabId[]>(initialTabs);

  // While the prompt is showing, the active session is home-only.
  // After accept/decline, the state collapses to either initialTabs or HOME_ONLY.
  const [state, setState] = useState<TabState>({
    tabs: showRestorePrompt ? [...HOME_ONLY] : initialTabs,
    activeIndex: 0,
  });

  // Persist on every tabs change AFTER the user has resolved the restore prompt.
  useEffect(() => {
    if (showRestorePrompt) return; // don't persist the home-only placeholder
    persist(state.tabs);
  }, [state.tabs, showRestorePrompt]);

  function openWalkthrough(walkthroughId: string, name: string) {
    setState((prev) => {
      const existing = prev.tabs.findIndex(
        (t) => t.kind === "walkthrough" && t.walkthroughId === walkthroughId,
      );
      if (existing >= 0) {
        // Update cached label if changed (rename flow), then focus.
        const next = prev.tabs.map((t, i) =>
          i === existing && t.kind === "walkthrough"
            ? { ...t, name }
            : t,
        );
        return { tabs: next, activeIndex: existing };
      }
      const newTabs: TabId[] = [
        ...prev.tabs,
        { kind: "walkthrough", walkthroughId, name },
      ];
      return { tabs: newTabs, activeIndex: newTabs.length - 1 };
    });
  }

  function closeTab(index: number) {
    setState((prev) => {
      const target = prev.tabs[index];
      if (!target) return prev;
      switch (target.kind) {
        case "home":
          return prev; // Home cannot be closed (D-01)
        case "walkthrough": {
          const tabs = prev.tabs.filter((_, i) => i !== index);
          // Active-index recompute:
          //  - if we closed before the active tab, shift it left by 1
          //  - if we closed the active tab, fall back to the previous tab
          //  - clamp to [0, tabs.length - 1]
          let activeIndex = prev.activeIndex;
          if (index < prev.activeIndex) {
            activeIndex = prev.activeIndex - 1;
          } else if (index === prev.activeIndex) {
            activeIndex = Math.max(0, prev.activeIndex - 1);
          }
          activeIndex = Math.max(0, Math.min(activeIndex, tabs.length - 1));
          return { tabs, activeIndex };
        }
        default: {
          // Phase 1 anti-pattern: literal-union switch needs a runtime default arm.
          const _exhaustive: never = target;
          throw new RangeError(
            `Unknown tab kind: ${JSON.stringify(_exhaustive)}`,
          );
        }
      }
    });
  }

  function setActive(index: number) {
    setState((prev) => {
      if (index < 0 || index >= prev.tabs.length) return prev;
      return { ...prev, activeIndex: index };
    });
  }

  function acceptRestore() {
    setState({ tabs: restoreCandidate, activeIndex: 0 });
    setShowRestorePrompt(false);
  }

  function declineRestore() {
    setState({ tabs: [...HOME_ONLY], activeIndex: 0 });
    setShowRestorePrompt(false);
  }

  return {
    ...state,
    openWalkthrough,
    closeTab,
    setActive,
    showRestorePrompt,
    restoreTabCount: initialWalkthroughCount,
    acceptRestore,
    declineRestore,
  };
}
