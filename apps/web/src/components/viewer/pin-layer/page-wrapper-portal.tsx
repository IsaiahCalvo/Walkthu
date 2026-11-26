"use client";

import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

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
    const escapedKey =
      typeof CSS !== "undefined" && typeof CSS.escape === "function"
        ? CSS.escape(key)
        : key.replace(/"/g, '\\"');
    const selector = `[data-page-key="${escapedKey}"]`;
    let cancelled = false;
    let current: HTMLElement | null = null;

    function syncTarget() {
      if (cancelled) return;
      if (
        current &&
        current.isConnected &&
        current.getAttribute("data-page-key") === key
      ) {
        return;
      }
      const el = document.querySelector<HTMLElement>(selector);
      if (el !== current) {
        current = el;
        setTarget(el);
      }
    }

    syncTarget();
    if (typeof MutationObserver === "undefined") {
      return () => {
        cancelled = true;
        setTarget(null);
      };
    }

    const observer = new MutationObserver(syncTarget);
    observer.observe(document.body, { childList: true, subtree: true });
    return () => {
      cancelled = true;
      observer.disconnect();
      setTarget(null);
    };
  }, [floorId, pageIndex]);

  if (!target) return null;
  return createPortal(children, target);
}
