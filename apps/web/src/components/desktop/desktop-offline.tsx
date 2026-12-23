"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "@/lib/web-runtime/navigation";
import type { DesktopOffline as Offline } from "@/lib/desktop/desktop-offline";
import { addWalkthroughEventListener } from "@/lib/walkthrough-events";

const WALK = /^\/(?:walkthroughs|survey-projects\/[^/]+\/walks)\/([^/]+)\/?$/;

function walkOnScreen(): string | null {
  const id = WALK.exec(window.location.pathname)?.[1];
  return id ? decodeURIComponent(id) : null;
}

/** Keeps the desktop app's walks on the computer; draws nothing (KAL-993). */
export function DesktopOffline({ userId }: { userId: string }) {
  const path = usePathname();
  const offline = useRef<Offline | null>(null);

  useEffect(() => {
    let stopped = false;
    void import("@/lib/desktop/desktop-offline").then(({ startDesktopOffline }) => {
      if (stopped) return;
      offline.current = startDesktopOffline(userId);
      offline.current.show(walkOnScreen());
    });
    // A tab changes the address without the router, so its path alone misses it.
    const removeTab = addWalkthroughEventListener("walkthrough.tab.activated", () => offline.current?.show(walkOnScreen()));
    return () => {
      stopped = true;
      removeTab();
      offline.current?.stop();
      offline.current = null;
    };
  }, [userId]);

  useEffect(() => {
    offline.current?.show(walkOnScreen());
  }, [path]);

  return null;
}
