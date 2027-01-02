"use client";

import { finishBeforeLeavingTab, finishTyping } from "@/lib/finish-typing";
import { useEffect, useRef, useState } from "react";

export const STORAGE_KEY = "walkthrough.openTabIds.v1" as const;
// Who the saved tabs belong to. The list lives per browser, so without this
// a second account signing in on the same browser saw the first account's
// walk tabs (tester report, Walkthu #350).
export const STORAGE_OWNER_KEY = "walkthrough.openTabIds.owner.v1" as const;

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
  reorderTabs(fromId: string, toId: string): void;
};

const HOME_ONLY: TabId[] = [{ kind: "home" }];

/**
 * Tabs with each walkthrough's loaded name. A tab opened from a link starts
 * as "Walkthrough" and kept that label for good; this fixes it once the
 * walkthrough loads. Returns the same array when nothing changes.
 */
export function renameTabs(tabs: TabId[], names: ReadonlyMap<string, string>): TabId[] {
  let changed = false;
  const next = tabs.map((t) => {
    if (t.kind !== "walkthrough") return t;
    const name = names.get(t.walkthroughId)?.trim();
    if (!name || name === t.name) return t;
    changed = true;
    return { ...t, name };
  });
  return changed ? next : tabs;
}

/** With no account: the files kept on this device, in a list of their own, so
 * looking round without an account never drops an account's open tabs. */
export const GUEST_TABS_OWNER = "guest" as const;

function keysFor(ownerId?: string | null) {
  const suffix = ownerId === GUEST_TABS_OWNER ? ".guest" : "";
  return { tabs: `${STORAGE_KEY}${suffix}`, owner: `${STORAGE_OWNER_KEY}${suffix}` };
}

/** True when this window has shown no tabs yet: a start, not a reload. */
export function isFreshStart(ownerId?: string | null): boolean {
  try {
    return window.sessionStorage.getItem(keysFor(ownerId).tabs) === null;
  } catch {
    return false;
  }
}

export function loadTabsFromStorage(ownerId?: string | null): TabId[] {
  if (typeof window === "undefined") return [...HOME_ONLY];
  const key = keysFor(ownerId);
  try {
    // This window's own tabs first: another window's open walks must not show
    // up here on a reload (#1074). A new window starts from the last saved set.
    const store = window.sessionStorage?.getItem(key.tabs) ? window.sessionStorage : window.localStorage;
    // Tabs saved before the owner was stamped have none; keep those.
    const owner = store.getItem(key.owner);
    if (ownerId && owner && owner !== ownerId) return [...HOME_ONLY];
    const raw = store.getItem(key.tabs);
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

function persist(tabs: TabId[], ownerId?: string | null) {
  if (typeof window === "undefined") return;
  const key = keysFor(ownerId);
  try {
    for (const store of [window.sessionStorage, window.localStorage]) {
      if (!store) continue;
      store.setItem(key.tabs, JSON.stringify(tabs));
      if (ownerId) store.setItem(key.owner, ownerId);
    }
  } catch {
    // private mode / quota — ignore
  }
}

export type UseTabStateReturn = TabState &
  TabActions & {
    /** Give walkthrough tabs their loaded names without changing which tab is open. */
    nameTabs(names: ReadonlyMap<string, string>): void;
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
export function useTabState(ownerId?: string | null): UseTabStateReturn {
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
    persist(state.tabs, ownerId);
  }, [state.tabs, ownerId]);

  function openWalkthrough(walkthroughId: string, name: string) {
    finishBeforeLeavingTab();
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

  function nameTabs(names: ReadonlyMap<string, string>) {
    setState((prev) => {
      const tabs = renameTabs(prev.tabs, names);
      return tabs === prev.tabs ? prev : { ...prev, tabs };
    });
  }

  function closeTab(index: number) {
    finishTyping();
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
          //  - prefer the next drawing, then the previous drawing, then Home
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
          // Phase 1 anti-pattern: literal-union switch needs a runtime default arm.
          const _exhaustive: never = target;
          throw new RangeError(
            `Unknown tab kind: ${JSON.stringify(_exhaustive)}`,
          );
        }
      }
    });
  }

  function reorderTabs(fromId: string, toId: string) {
    setState((prev) => {
      const indexOf = (id: string) => prev.tabs.findIndex((tab) => tab.kind === "walkthrough" && tab.walkthroughId === id);
      const from = indexOf(fromId);
      const to = indexOf(toId);
      if (from < 0 || to < 0 || from === to) return prev;
      const active = prev.tabs[prev.activeIndex]!;
      const tabs = [...prev.tabs];
      const [moved] = tabs.splice(from, 1);
      tabs.splice(to, 0, moved!);
      return { tabs, activeIndex: tabs.indexOf(active) };
    });
  }

  function setActive(index: number) {
    if (index !== state.activeIndex) finishBeforeLeavingTab();
    else finishTyping();
    setState((prev) => {
      if (index < 0 || index >= prev.tabs.length) return prev;
      return { ...prev, activeIndex: index };
    });
  }

  return {
    ...state,
    openWalkthrough,
    nameTabs,
    closeTab,
    reorderTabs,
    setActive,
    applyHydratedTabs,
  };
}
