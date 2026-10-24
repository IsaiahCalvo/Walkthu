"use client";

import { useEffect, useRef, useState } from "react";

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
  closeTabs(walkthroughIds: string[]): void;
  setActive(index: number): void;
  reorderTabs(walkthroughIds: string[]): void;
  renameTab(walkthroughId: string, name: string): void;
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
          // Unknown kinds (e.g. from a future version) are silently dropped here —
          // the storage key is versioned (v1) so a real schema bump uses a new key.
          continue;
      }
    }
    if (!homeSeen) out.unshift({ kind: "home" });
    return out.length ? out : [...HOME_ONLY];
  } catch {
    // Corrupt storage must not block Home.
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
    /**
     * Called by the parent ONCE post-mount with the hydrated initial tabs
     * (read from localStorage + synthesized from the `/walkthroughs/<id>`
     * deep-link path). Saved tabs are kept, with Home active by default.
     *
     * If `urlActiveWalkthroughId` is provided, activate that walkthrough
     * because the URL is the user's explicit choice.
     *
     * Idempotent — calling it twice is a no-op (an internal "applied" ref
     * latches after the first call).
     */
    applyHydratedTabs(
      initialTabs: TabId[],
      urlActiveWalkthroughId?: string | null,
    ): void;
  };

/**
 * SSR contract:
 *
 * - Initial render (server AND first client paint) MUST produce the SAME DOM.
 *   To guarantee that, this hook initializes its state from a constant
 *   (`[home]`) — it does NOT read `window`, `localStorage`, or `location`
 *   inside the `useState` initializer.
 *
 * - The parent component (`<TabShell>`) is responsible for calling
 *   `applyHydratedTabs(initialTabs)` from a `useEffect` AFTER mount, passing
 *   the result of `loadTabsFromStorage()` plus any deep-link synthesis from
 *   `window.location.pathname`. That call may restore saved tabs or inject
 *   a deep-linked walkthrough tab — both of which only happen post-
 *   hydration so React never sees a server/client tree mismatch.
 *
 * - The `persist()` effect is gated on the same "applied" latch — until the
 *   parent has called `applyHydratedTabs`, the home-only default is NOT
 *   written back to localStorage (otherwise the saved tabs would be lost).
 */
export function useTabState(): UseTabStateReturn {
  // SSR-safe defaults — no window access, no localStorage read.
  const [state, setState] = useState<TabState>({
    tabs: [...HOME_ONLY],
    activeIndex: 0,
  });
  // Latch — true once `applyHydratedTabs` has been called (idempotent).
  const appliedRef = useRef(false);

  function applyHydratedTabs(
    initialTabs: TabId[],
    urlActiveWalkthroughId?: string | null,
  ) {
    if (appliedRef.current) return;
    appliedRef.current = true;

    const activeIndex = urlActiveWalkthroughId
      ? initialTabs.findIndex(
          (tab) =>
            tab.kind === "walkthrough" &&
            tab.walkthroughId === urlActiveWalkthroughId,
        )
      : 0;
    setState({ tabs: initialTabs, activeIndex: Math.max(0, activeIndex) });
  }

  // Persist on every tabs change after hydration has been applied.
  useEffect(() => {
    if (!appliedRef.current) return;
    persist(state.tabs);
  }, [state.tabs]);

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
          //  - if we closed the active tab, use the next document, else the previous tab
          //  - clamp to [0, tabs.length - 1]
          let activeIndex = prev.activeIndex;
          if (index < prev.activeIndex) {
            activeIndex = prev.activeIndex - 1;
          } else if (index === prev.activeIndex) {
            activeIndex = Math.min(prev.activeIndex, tabs.length - 1);
          }
          activeIndex = Math.max(0, Math.min(activeIndex, tabs.length - 1));
          return { tabs, activeIndex };
        }
        default: {
          const _exhaustive: never = target;
          throw new RangeError(
            `Unknown tab kind: ${JSON.stringify(_exhaustive)}`,
          );
        }
      }
    });
  }

  function closeTabs(walkthroughIds: string[]) {
    const closing = new Set(walkthroughIds);
    setState((prev) => {
      const active = prev.tabs[prev.activeIndex];
      const tabs = prev.tabs.filter((tab) => tab.kind === "home" || !closing.has(tab.walkthroughId));
      return { tabs, activeIndex: Math.max(0, tabs.indexOf(active!)) };
    });
  }

  function reorderTabs(walkthroughIds: string[]) {
    setState((prev) => {
      const documents = prev.tabs.filter((tab) => tab.kind === "walkthrough");
      const byId = new Map(documents.map((tab) => [tab.walkthroughId, tab]));
      if (
        walkthroughIds.length !== documents.length ||
        new Set(walkthroughIds).size !== documents.length ||
        walkthroughIds.some((id) => !byId.has(id))
      ) return prev;
      const active = prev.tabs[prev.activeIndex];
      const tabs: TabId[] = [
        { kind: "home" },
        ...walkthroughIds.map((id) => byId.get(id)!),
      ];
      const activeIndex = active?.kind === "walkthrough"
        ? tabs.findIndex((tab) => tab.kind === "walkthrough" && tab.walkthroughId === active.walkthroughId)
        : 0;
      return { tabs, activeIndex };
    });
  }

  function renameTab(walkthroughId: string, name: string) {
    setState((prev) => ({
      ...prev,
      tabs: prev.tabs.map((tab) =>
        tab.kind === "walkthrough" && tab.walkthroughId === walkthroughId
          ? { ...tab, name }
          : tab,
      ),
    }));
  }

  function setActive(index: number) {
    setState((prev) => {
      if (index < 0 || index >= prev.tabs.length) return prev;
      return { ...prev, activeIndex: index };
    });
  }

  return {
    ...state,
    openWalkthrough,
    closeTab,
    closeTabs,
    setActive,
    reorderTabs,
    renameTab,
    applyHydratedTabs,
  };
}
