"use client";

import { useCallback, useEffect, useRef } from "react";
import {
  addWalkthroughEventListener,
  dispatchWalkthroughEvent,
  type WalkthroughBrowserEventPayloads,
} from "@/lib/walkthrough-events";
import {
  clearPendingWalkthroughOpen,
  consumePendingWalkthroughOpen,
} from "@/lib/walkthrough-open-queue";
import {
  SPA_NAV_EVENT,
  syncRouterLocation,
  type SpaNavEventDetail,
} from "@/lib/web-runtime/navigation";
import { lastHomeAddress } from "@/lib/last-home-page";
import { closeLightPopovers } from "@/lib/dismiss-rules";
import { closeTabAndActivateFallback } from "./tab-shell-close";
import type { UseTabStateReturn } from "./tab-state";

type TabShellRouter = {
  push: (href: string, options?: { scroll?: boolean }) => void;
};

type TabActivatedPayload =
  WalkthroughBrowserEventPayloads["walkthrough.tab.activated"];

type ActivationEnvironment = {
  currentPath: string;
  historyPush: (path: string) => void;
  routerPush: (path: string) => void;
  dispatchActivated: (payload: TabActivatedPayload) => void;
  logActivated?: (payload: TabActivatedPayload) => void;
};

export function activateHomeRoute({
  hasCachedHome,
  currentPath,
  historyPush,
  routerPush,
  dispatchActivated,
  logActivated,
}: ActivationEnvironment & {
  hasCachedHome: boolean;
}) {
  const cached = hasCachedHome && currentPath !== "/";
  const payload: TabActivatedPayload = {
    kind: "home",
    cached,
    path: "/",
  };

  if (cached) {
    historyPush(lastHomeAddress());
    logActivated?.(payload);
    dispatchActivated(payload);
    return;
  }

  logActivated?.(payload);
  dispatchActivated(payload);
  routerPush(lastHomeAddress());
}

export function activateWalkthroughRoute({
  walkthroughId,
  cached,
  currentPath,
  historyPush,
  dispatchActivated,
  logActivated,
  warmWalkthrough,
}: ActivationEnvironment & {
  walkthroughId: string;
  cached: boolean;
  warmWalkthrough: (walkthroughId: string) => void;
}) {
  const path = `/walkthroughs/${walkthroughId}`;
  const payload: TabActivatedPayload = {
    kind: "walkthrough",
    walkthroughId,
    cached,
    path,
  };

  if (currentPath !== path) {
    historyPush(path);
  }
  logActivated?.(payload);
  dispatchActivated(payload);
  if (!cached) warmWalkthrough(walkthroughId);
}

export function openWalkthroughFromApp({
  walkthroughId,
  name,
  openWalkthrough,
  ...activation
}: ActivationEnvironment & {
  walkthroughId: string;
  name: string;
  cached: boolean;
  openWalkthrough: (walkthroughId: string, name: string) => void;
  warmWalkthrough: (walkthroughId: string) => void;
}) {
  openWalkthrough(walkthroughId, name);
  activateWalkthroughRoute({ walkthroughId, ...activation });
}

export function useTabActivation({
  tab,
  router,
  hasCachedHome,
  viewerRegistry,
  warmWalkthrough,
  closeWalkthroughViewer,
}: {
  tab: UseTabStateReturn;
  router: TabShellRouter;
  hasCachedHome: boolean;
  viewerRegistry: ReadonlyMap<string, unknown>;
  warmWalkthrough: (walkthroughId: string) => void | Promise<void>;
  closeWalkthroughViewer: (walkthroughId: string) => void;
}) {
  const tabRef = useRef(tab);

  useEffect(() => {
    tabRef.current = tab;
  }, [tab]);

  const activateHome = useCallback(() => {
    activateHomeRoute({
      hasCachedHome,
      currentPath: window.location.pathname,
      historyPush: (path) => {
        window.history.pushState(null, "", path);
        // Keep SpaRouterProvider search params in sync so returning to Home
        // from a walkthrough doesn't leave a stale ?section=settings view (#371).
        syncRouterLocation("tab-shell");
      },
      routerPush: (path) => router.push(path, { scroll: false }),
      dispatchActivated: (payload) =>
        dispatchWalkthroughEvent("walkthrough.tab.activated", payload),
      logActivated: (payload) => console.log("[tab-shell:activate]", payload),
    });
  }, [hasCachedHome, router]);

  const activateWalkthrough = useCallback(
    (walkthroughId: string) => {
      activateWalkthroughRoute({
        walkthroughId,
        cached: viewerRegistry.has(walkthroughId),
        currentPath: window.location.pathname,
        historyPush: (path) => window.history.pushState(null, "", path),
        routerPush: (path) => router.push(path, { scroll: false }),
        dispatchActivated: (payload) =>
          dispatchWalkthroughEvent("walkthrough.tab.activated", payload),
        logActivated: (payload) => console.log("[tab-shell:activate]", payload),
        warmWalkthrough: (id) => {
          void warmWalkthrough(id);
        },
      });
    },
    [router, viewerRegistry, warmWalkthrough],
  );

  useEffect(() => {
    function handleOpen(
      detail: WalkthroughBrowserEventPayloads["walkthrough.open"],
    ) {
      clearPendingWalkthroughOpen(detail);
      const { walkthroughId, name } = detail;
      openWalkthroughFromApp({
        walkthroughId,
        name,
        cached: viewerRegistry.has(walkthroughId),
        currentPath: window.location.pathname,
        openWalkthrough: (id, nextName) =>
          tabRef.current.openWalkthrough(id, nextName),
        historyPush: (path) => window.history.pushState(null, "", path),
        routerPush: (path) => router.push(path, { scroll: false }),
        dispatchActivated: (payload) =>
          dispatchWalkthroughEvent("walkthrough.tab.activated", payload),
        logActivated: (payload) => console.log("[tab-shell:activate]", payload),
        warmWalkthrough: (id) => {
          void warmWalkthrough(id);
        },
      });
    }

    const removeOpen = addWalkthroughEventListener("walkthrough.open", (e) => {
      if (!e.detail) return;
      handleOpen(e.detail);
    });
    const pendingOpen = consumePendingWalkthroughOpen();
    if (pendingOpen) handleOpen(pendingOpen);
    const removeRenamed = addWalkthroughEventListener(
      "walkthrough.renamed",
      (e) => {
        if (!e.detail) return;
        tabRef.current.nameTabs(
          new Map([[e.detail.walkthroughId, e.detail.name]]),
        );
      },
    );
    const removeClose = addWalkthroughEventListener("walkthrough.close", (e) => {
      if (!e.detail) return;
      const currentTab = tabRef.current;
      const idx = currentTab.tabs.findIndex(
        (tabId) =>
          tabId.kind === "walkthrough" &&
          tabId.walkthroughId === e.detail.walkthroughId,
      );
      if (idx < 0) {
        closeWalkthroughViewer(e.detail.walkthroughId);
        return;
      }
      closeTabAndActivateFallback({
        tabs: currentTab.tabs,
        activeIndex: currentTab.activeIndex,
        closingIndex: idx,
        closeTab: currentTab.closeTab,
        closeWalkthroughViewer,
        activateHome,
        activateWalkthrough,
      });
    });
    return () => {
      removeOpen();
      removeRenamed();
      removeClose();
    };
  }, [
    activateHome,
    activateWalkthrough,
    closeWalkthroughViewer,
    router,
    viewerRegistry,
    warmWalkthrough,
  ]);

  // Tab switches push plain history entries (pushState), and SPA router
  // navigations (such as Settings from the user menu or invite redirects) emit
  // SPA_NAV_EVENT. Sync the active tab on both so the address and visible tab
  // never drift out of sync (#371).
  useEffect(() => {
    function syncTabFromLocation(event: Event) {
      if (event.type === SPA_NAV_EVENT) {
        const detail = (event as CustomEvent<SpaNavEventDetail | undefined>).detail;
        if (detail?.source === "tab-shell") return;
      }
      const target = tabForPath(window.location.pathname);
      if (!target) return;
      const current = tabRef.current;
      if (target.kind === "home") {
        const homeIndex = current.tabs.findIndex((t) => t.kind === "home");
        const wasOnHome = homeIndex >= 0 && current.activeIndex === homeIndex;
        if (event.type === "popstate" && !wasOnHome) closeLightPopovers(event);
        if (homeIndex >= 0 && !wasOnHome) current.setActive(homeIndex);
        if (event.type === "popstate" || !wasOnHome) {
          dispatchWalkthroughEvent("walkthrough.tab.activated", {
            kind: "home",
            cached: hasCachedHome,
            path: "/",
          });
        }
        return;
      }
      const { walkthroughId } = target;
      const existing = current.tabs.find(
        (t) => t.kind === "walkthrough" && t.walkthroughId === walkthroughId,
      );
      current.openWalkthrough(
        walkthroughId,
        existing?.kind === "walkthrough" ? existing.name : "",
      );
      const cached = viewerRegistry.has(walkthroughId);
      dispatchWalkthroughEvent("walkthrough.tab.activated", {
        kind: "walkthrough",
        walkthroughId,
        cached,
        path: window.location.pathname,
      });
      if (!cached) void warmWalkthrough(walkthroughId);
    }
    window.addEventListener("popstate", syncTabFromLocation);
    window.addEventListener(SPA_NAV_EVENT, syncTabFromLocation);
    return () => {
      window.removeEventListener("popstate", syncTabFromLocation);
      window.removeEventListener(SPA_NAV_EVENT, syncTabFromLocation);
    };
  }, [hasCachedHome, viewerRegistry, warmWalkthrough]);

  return { activateHome, activateWalkthrough };
}

/** Which tab an address belongs to: Home, a walkthrough, or neither. */
export function tabForPath(
  pathname: string,
): { kind: "home" } | { kind: "walkthrough"; walkthroughId: string } | null {
  if (pathname === "/" || pathname === "") return { kind: "home" };
  const match = /^\/walkthroughs\/([^/]+)\/?$/.exec(pathname);
  if (!match) return null;
  return { kind: "walkthrough", walkthroughId: decodeURIComponent(match[1]) };
}
