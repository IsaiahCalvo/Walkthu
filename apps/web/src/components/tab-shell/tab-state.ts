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
    /**
     * Called by the parent ONCE post-mount with the hydrated initial tabs
     * (read from localStorage + synthesized from the `/walkthroughs/<id>`
     * deep-link path). If the candidate contains ≥ 1 walkthrough tab, the
     * restore prompt is shown; otherwise the candidate becomes the active
     * state immediately (the home-only no-op case).
     *
     * If `urlActiveWalkthroughId` is provided, the restore prompt is SKIPPED
     * and the matching walkthrough tab is activated directly — the URL is
     * the user's explicit intent, no need to ask. Saved tabs are still
     * adopted so the user keeps their other open tabs.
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
 *   `window.location.pathname`. That call may toggle the restore prompt or
 *   inject a deep-linked walkthrough tab — both of which only happen post-
 *   hydration so React never sees a server/client tree mismatch.
 *
 * - The `persist()` effect is gated on the same "applied" latch — until the
 *   parent has called `applyHydratedTabs`, the home-only default is NOT
 *   written back to localStorage (otherwise the saved value would be
 *   destroyed before the restore prompt could read it).
 */
export function useTabState(): UseTabStateReturn {
  // SSR-safe defaults — no window access, no localStorage read.
  const [state, setState] = useState<TabState>({
    tabs: [...HOME_ONLY],
    activeIndex: 0,
  });
  const [showRestorePrompt, setShowRestorePrompt] = useState(false);
  const [restoreCandidate, setRestoreCandidate] = useState<TabId[]>([]);
  const [restoreTabCount, setRestoreTabCount] = useState(0);

  // Latch — true once `applyHydratedTabs` has been called (idempotent).
  const appliedRef = useRef(false);

  function applyHydratedTabs(
    initialTabs: TabId[],
    urlActiveWalkthroughId?: string | null,
  ) {
    if (appliedRef.current) return;
    appliedRef.current = true;

    // Cold-load on a /walkthroughs/<id> URL — adopt all tabs immediately
    // and activate the URL-matched walkthrough. The user's URL is their
    // explicit intent; no restore prompt needed.
    if (urlActiveWalkthroughId) {
      const idx = initialTabs.findIndex(
        (t) =>
          t.kind === "walkthrough" && t.walkthroughId === urlActiveWalkthroughId,
      );
      const activeIndex = idx >= 0 ? idx : 0;
      setState({ tabs: initialTabs, activeIndex });
      return;
    }

    const walkthroughCount = initialTabs.filter(
      (t) => t.kind === "walkthrough",
    ).length;

    if (walkthroughCount >= 1) {
      // Show restore prompt; keep active state home-only until the user
      // accepts or declines.
      setRestoreCandidate(initialTabs);
      setRestoreTabCount(walkthroughCount);
      setShowRestorePrompt(true);
      // state stays as HOME_ONLY — no setState here.
      return;
    }

    // No walkthroughs to restore — adopt the candidate immediately. This is
    // a no-op for the common "fresh load, no saved tabs" case (initialTabs
    // === [home]) and also covers the "saved state was just home" case.
    setState({ tabs: initialTabs, activeIndex: 0 });
  }

  // Persist on every tabs change AFTER hydration has been applied AND the
  // user has resolved any restore prompt.
  useEffect(() => {
    if (!appliedRef.current) return;
    if (showRestorePrompt) return;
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
      if (index === prev.activeIndex) return prev;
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
    restoreTabCount,
    acceptRestore,
    declineRestore,
    applyHydratedTabs,
  };
}
