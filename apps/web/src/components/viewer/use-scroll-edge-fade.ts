"use client";

import { useCallback, useEffect, useState, type CSSProperties } from "react";

// Wide enough to read as "more this way" at a glance (#520 found 20px faint).
const FADE_PX = 36;

export type ScrollEdges = { left: boolean; right: boolean };

/** Which sides of a sideways-scrolling row still hide content. */
export function readScrollEdges(el: Pick<HTMLElement, "scrollLeft" | "scrollWidth" | "clientWidth">): ScrollEdges {
  const max = el.scrollWidth - el.clientWidth;
  if (max <= 1) return { left: false, right: false };
  return { left: el.scrollLeft > 1, right: el.scrollLeft < max - 1 };
}

/** A mask that fades a side out only while more content waits past it. */
export function scrollEdgeMask({ left, right }: ScrollEdges): CSSProperties | undefined {
  if (!left && !right) return undefined;
  const start = left ? `transparent, black ${FADE_PX}px` : "black, black";
  const end = right ? `black calc(100% - ${FADE_PX}px), transparent` : "black, black";
  const mask = `linear-gradient(to right, ${start}, ${end})`;
  return { maskImage: mask, WebkitMaskImage: mask };
}

/**
 * On a phone the tool row is wider than its slot and scrolls sideways. A
 * hard cut left half an icon at the edge, which read as a broken button;
 * a short fade says "more this way" instead.
 */
export function useScrollEdgeFade() {
  const [el, setEl] = useState<HTMLElement | null>(null);
  const [edges, setEdges] = useState<ScrollEdges>({ left: false, right: false });

  useEffect(() => {
    if (!el) return;
    const update = () => {
      const next = readScrollEdges(el);
      setEdges(prev => (prev.left === next.left && prev.right === next.right ? prev : next));
    };
    update();
    el.addEventListener("scroll", update, { passive: true });
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update);
    observer?.observe(el);
    if (el.firstElementChild) observer?.observe(el.firstElementChild);
    return () => {
      el.removeEventListener("scroll", update);
      observer?.disconnect();
    };
  }, [el]);

  const ref = useCallback((node: HTMLElement | null) => setEl(node), []);
  return { ref, style: scrollEdgeMask(edges) };
}
