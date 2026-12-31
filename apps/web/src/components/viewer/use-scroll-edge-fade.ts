"use client";

import { useCallback, useEffect, useState, type CSSProperties } from "react";

// Wide enough to read as "more this way" at a glance (#520 found 20px faint).
const FADE_PX = 36;

/** Show a newly opened tool strip without scrolling the page or its canvas.
 * For a wide strip, start at its first tool unless the last pick is farther
 * right. Leave the active button clear of the fades at both ends. */
export function revealToolStrip(row: HTMLElement, strip: HTMLElement, active: HTMLElement) {
  const max = row.scrollWidth - row.clientWidth;
  if (max <= 1) return;
  const left = row.getBoundingClientRect().left;
  const start = strip.getBoundingClientRect().left - left - FADE_PX;
  const end = active.getBoundingClientRect().right - left - row.clientWidth + FADE_PX;
  row.scrollLeft = Math.min(max, Math.max(0, row.scrollLeft + Math.max(start, end)));
}

/** For a column ("y"), `left` is its top and `right` its bottom. */
export type ScrollEdges = { left: boolean; right: boolean };
export type ScrollAxis = "x" | "y";

type Scrollable = Pick<HTMLElement, "scrollLeft" | "scrollWidth" | "clientWidth">
  & Partial<Pick<HTMLElement, "scrollTop" | "scrollHeight" | "clientHeight">>;

/** Which ends of a scrolling row (or, "y", column) still hide content. */
export function readScrollEdges(el: Scrollable, axis: ScrollAxis = "x"): ScrollEdges {
  const pos = axis === "y" ? el.scrollTop ?? 0 : el.scrollLeft;
  const max = axis === "y"
    ? (el.scrollHeight ?? 0) - (el.clientHeight ?? 0)
    : el.scrollWidth - el.clientWidth;
  if (max <= 1) return { left: false, right: false };
  return { left: pos > 1, right: pos < max - 1 };
}

/** A mask that fades an end out only while more content waits past it. */
export function scrollEdgeMask({ left, right }: ScrollEdges, axis: ScrollAxis = "x"): CSSProperties | undefined {
  if (!left && !right) return undefined;
  const start = left ? `transparent, black ${FADE_PX}px` : "black, black";
  const end = right ? `black calc(100% - ${FADE_PX}px), transparent` : "black, black";
  const mask = `linear-gradient(${axis === "y" ? "to bottom" : "to right"}, ${start}, ${end})`;
  return { maskImage: mask, WebkitMaskImage: mask };
}

/**
 * On a phone the tool row is wider than its slot and scrolls sideways. A
 * hard cut left half an icon at the edge, which read as a broken button;
 * a short fade says "more this way" instead. The rail's tool column ("y")
 * fades its top and bottom the same way.
 */
export function useScrollEdgeFade(axis: ScrollAxis = "x") {
  const [el, setEl] = useState<HTMLElement | null>(null);
  const [edges, setEdges] = useState<ScrollEdges>({ left: false, right: false });

  useEffect(() => {
    if (!el) return;
    const update = () => {
      const next = readScrollEdges(el, axis);
      setEdges(prev => (prev.left === next.left && prev.right === next.right ? prev : next));
    };
    update();
    el.addEventListener("scroll", update, { passive: true });
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update);
    observer?.observe(el);
    if (el.firstElementChild) observer?.observe(el.firstElementChild);
    // A leaving tool strip lies past the row's end until it is gone, and its
    // going resizes nothing: without this the last button stayed half faded.
    const content = typeof MutationObserver === "undefined" ? null : new MutationObserver(update);
    content?.observe(el, { childList: true, subtree: true });
    return () => {
      el.removeEventListener("scroll", update);
      observer?.disconnect();
      content?.disconnect();
    };
  }, [el, axis]);

  const ref = useCallback((node: HTMLElement | null) => setEl(node), []);
  return { ref, style: scrollEdgeMask(edges, axis) };
}

/** The phone rail's column: bring a newly opened group's tools into view, as
 * Survey does (MobilePdfViewerChrome.jsx). It shows all of them that fit under
 * the icon that stands over them, clear of the edge's fade, and always the
 * picked one. */
export function revealRailTools(column: HTMLElement, strip: HTMLElement, active: HTMLElement) {
  const max = column.scrollHeight - column.clientHeight;
  if (max <= 1) return;
  const top = column.getBoundingClientRect().top;
  const box = strip.getBoundingClientRect();
  const start = box.top - top;
  const bottom = top + column.clientHeight;
  const picked = active.getBoundingClientRect().bottom - bottom;
  const all = Math.min(box.bottom + EDGE_CLEAR - bottom, start - RAIL_ICON_OVER);
  const by = Math.max(all, picked) > 0 ? Math.max(all, picked) : start < 0 ? start : 0;
  if (!by) return;
  const to = Math.min(max, Math.max(0, column.scrollTop + by));
  const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  if (still || !column.scrollTo) column.scrollTop = to;
  else column.scrollTo({ top: to, behavior: "smooth" });
}

/** The last tool stands this far from the faded edge. */
const EDGE_CLEAR = 8;
/** The icon and its gap that stay over the opened tools. */
const RAIL_ICON_OVER = 40;
