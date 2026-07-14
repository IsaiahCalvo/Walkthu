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
    historyPush("/");
    logActivated?.(payload);
    dispatchActivated(payload);
    return;
  }

  logActivated?.(payload);
  dispatchActivated(payload);
  routerPush("/");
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
      historyPush: (path) => window.history.pushState(null, "", path),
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
        tabRef.current.openWalkthrough(e.detail.walkthroughId, e.detail.name);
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

  return { activateHome, activateWalkthrough };
}
