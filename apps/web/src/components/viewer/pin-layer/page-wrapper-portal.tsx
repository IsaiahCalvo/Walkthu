"use client";

import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

// PDF settle re-rasterization can replace the page wrapper mid-session, so this
// keeps re-querying and re-anchors the portal when the target element changes.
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
    const selector = `[data-page-key="${CSS.escape(key)}"]`;
    let cancelled = false;
    let rafId: number | null = null;
    let current: HTMLElement | null = null;

    function tick() {
      if (cancelled) return;
      const el = document.querySelector<HTMLElement>(selector);
      if (el !== current) {
        current = el;
        setTarget(el);
      }
      rafId = requestAnimationFrame(tick);
    }

    // The page wrapper is already committed before effects run. Mount pins now;
    // subsequent frames still re-anchor them after PDF wrapper replacement.
    tick();
    return () => {
      cancelled = true;
      if (rafId !== null) cancelAnimationFrame(rafId);
      setTarget(null);
    };
  }, [floorId, pageIndex]);

  if (!target) return null;
  return createPortal(children, target);
}
