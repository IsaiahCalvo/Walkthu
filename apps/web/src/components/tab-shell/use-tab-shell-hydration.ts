"use client";

import { useEffect, useRef } from "react";
import { dispatchQueuedWalkthroughOpen } from "@/lib/walkthrough-open-queue";
import { documentToStartWith } from "@/lib/start-at";
import {
  isFreshStart,
  loadTabsFromStorage,
  type TabId,
  type UseTabStateReturn,
} from "./tab-state";

declare global {
  interface Window {
    __walkthroughTabShellMounted?: boolean;
  }
}

export type TabShellHydration = {
  tabs: TabId[];
  urlActiveWalkthroughId: string | null;
};

export function buildTabShellHydration(
  storedTabs: TabId[],
  pathname: string,
): TabShellHydration {
  const urlActiveWalkthroughId = walkthroughIdFromPathname(pathname);
  const tabs = [...storedTabs];

  if (
    urlActiveWalkthroughId &&
    !tabs.some(
      (tab) =>
        tab.kind === "walkthrough" &&
        tab.walkthroughId === urlActiveWalkthroughId,
    )
  ) {
    tabs.push({
      kind: "walkthrough",
      walkthroughId: urlActiveWalkthroughId,
      name: "Walkthrough",
    });
  }

  return { tabs, urlActiveWalkthroughId };
}

export function walkthroughIdFromPathname(pathname: string) {
  const match = pathname.match(/^\/walkthroughs\/([^/?#]+)/);
  return match?.[1] ?? null;
}

export function useTabShellHydration({
  applyHydratedTabs,
  ownerId,
}: {
  applyHydratedTabs: UseTabStateReturn["applyHydratedTabs"];
  ownerId?: string | null;
}) {
  const ownerIdRef = useRef(ownerId);
  const applyHydratedTabsRef = useRef(applyHydratedTabs);

  useEffect(() => {
    applyHydratedTabsRef.current = applyHydratedTabs;
  }, [applyHydratedTabs]);

  useEffect(() => {
    // Settings, "When the app opens": a new window on Home goes on to the last
    // document, for whoever asked for it. A reload stays where it was.
    const { pathname, search, hash } = window.location;
    const last = ownerIdRef.current && pathname === "/" && !search && !hash && isFreshStart(ownerIdRef.current)
      ? documentToStartWith(ownerIdRef.current)
      : null;
    const hydration = buildTabShellHydration(
      loadTabsFromStorage(ownerIdRef.current),
      window.location.pathname,
    );
    applyHydratedTabsRef.current(
      hydration.tabs,
      hydration.urlActiveWalkthroughId,
    );
    if (last) dispatchQueuedWalkthroughOpen({ walkthroughId: last.id, name: last.name });

    window.__walkthroughTabShellMounted = true;
    return () => {
      window.__walkthroughTabShellMounted = false;
    };
  }, []);
}
