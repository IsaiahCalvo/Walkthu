"use client";

import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { canGlide, fadeIn } from "@/lib/layout-glide";
import { MOTION_MS } from "@/lib/motion";

/**
 * Switching tabs fades the new tab's surface in over the old one, on
 * --motion-panel, instead of cutting (owner 2026-12-02: nothing jumps). The
 * tab surfaces are stacked layers in one box (tab-shell.tsx), so the old one
 * simply stays drawn underneath, out of reach (no clicks, hidden from
 * assistive tech), while the new one fades in on top; then it hides as
 * before. Reduce motion, or a browser with no Web Animations: the switch cuts
 * as it always did.
 *
 * Returns the key of the layer that is still leaving, or null. Give every
 * layer `data-tab-layer={key}`.
 */
export function useLayerFadeOver(
  activeKey: string,
  hostRef: RefObject<HTMLElement | null>,
): string | null {
  const [lastKey, setLastKey] = useState(activeKey);
  const [leavingKey, setLeavingKey] = useState<string | null>(null);
  if (activeKey !== lastKey) {
    setLastKey(activeKey);
    setLeavingKey(canGlide(hostRef.current) ? lastKey : null);
  }
  useEffect(() => {
    if (leavingKey === null) return;
    const timer = window.setTimeout(() => setLeavingKey(null), MOTION_MS.panel);
    return () => window.clearTimeout(timer);
  }, [leavingKey]);

  const firstRun = useRef(true);
  useLayoutEffect(() => {
    if (firstRun.current) {
      firstRun.current = false;
      return;
    }
    const host = hostRef.current;
    if (!host) return;
    for (const layer of Array.from(host.children) as HTMLElement[]) {
      if (layer.dataset.tabLayer === activeKey) fadeIn(layer, MOTION_MS.panel);
    }
  }, [activeKey, hostRef]);
  return leavingKey === activeKey ? null : leavingKey;
}

/** The layer's look while it is the one on screen, the one leaving, or hidden. */
export function layerPresence(key: string, activeKey: string, leavingKey: string | null) {
  if (key === activeKey) {
    return {
      style: { visibility: "visible", pointerEvents: "auto", zIndex: leavingKey ? 1 : undefined },
      ariaHidden: undefined,
      inert: undefined,
    } as const;
  }
  if (key === leavingKey) {
    return {
      style: { visibility: "visible", pointerEvents: "none", zIndex: undefined },
      ariaHidden: true,
      inert: true,
    } as const;
  }
  return {
    style: { visibility: "hidden", pointerEvents: "none", zIndex: undefined },
    ariaHidden: true,
    inert: undefined,
  } as const;
}
