"use client";

import { useEffect, useRef } from "react";
import {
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
    const hydration = buildTabShellHydration(
      loadTabsFromStorage(ownerIdRef.current),
      window.location.pathname,
    );
    applyHydratedTabsRef.current(
      hydration.tabs,
      hydration.urlActiveWalkthroughId,
    );

    window.__walkthroughTabShellMounted = true;
    return () => {
      window.__walkthroughTabShellMounted = false;
    };
  }, []);
}
