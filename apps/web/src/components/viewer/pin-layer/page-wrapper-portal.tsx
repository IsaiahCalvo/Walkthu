"use client";

import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { PageElement } from "../page-near";
import { watchPageWrappers } from "./page-wrapper-targets";

// PDF settle re-rasterization can replace the page wrapper mid-session, so a
// MutationObserver keeps the portal anchored if the target element changes
// without running a 60fps requestAnimationFrame loop on every PDF page.
export function PortalToPageWrapper({
  floorId,
  pageIndex,
  children,
}: {
  floorId: string;
  pageIndex: number;
  children: ReactNode;
}) {
  const [target, setTarget] = useState<HTMLElement | null>(null);

  useEffect(() => {
    const key = `${floorId}:${pageIndex}`;
    let current: HTMLElement | null = null;
    const stop = watchPageWrappers((find) => {
      if (current?.isConnected && current.getAttribute("data-page-key") === key) return;
      const el = find(key);
      if (el === current) return;
      current = el;
      setTarget(el);
    });
    return () => {
      stop();
      setTarget(null);
    };
  }, [floorId, pageIndex]);

  if (!target) return null;
  return createPortal(<PageElement.Provider value={target}>{children}</PageElement.Provider>, target);
}
