"use client";

import { useLayoutEffect } from "react";

/**
 * Survey's phone header rule (MobilePdfViewerChrome.jsx MobilePdfViewerHeader,
 * data-wrap-pages): the page control sits on the screen's middle with equal
 * room on both sides, so it needs its own width plus twice the wider side.
 * When that is more than the bar has, the page control moves to a second
 * row, centred, and the two sides keep the first. Nothing ever overlaps.
 */
export function pagesNeedOwnRow({
  available,
  left,
  middle,
  right,
}: {
  available: number;
  left: number;
  middle: number;
  right: number;
}): boolean {
  // Half a pixel of slack: sub-pixel widths must not flip a fitting bar.
  return middle + 2 * Math.max(left, right) > available + 0.5;
}

const PAGES = '[data-testid="phone-header-pages"]';
const LEFT = '[data-testid="viewer-top-bar"]';
const RIGHT = ".viewer-toolbar-history";

/**
 * Keeps `data-wrap-pages` on the phone header's grid (viewer-toolbar.tsx,
 * markup-chrome.css) true exactly when the page control has no room between
 * the two sides, measured again whenever the bar or a group changes size,
 * or a group comes or goes. Off (and the mark gone) when not `enabled`.
 */
export function usePhoneHeaderFit(grid: HTMLElement | null, enabled: boolean) {
  useLayoutEffect(() => {
    if (!grid) return undefined;
    if (!enabled) {
      grid.removeAttribute("data-wrap-pages");
      return undefined;
    }
    const width = (element: Element | null) => (element ? element.getBoundingClientRect().width : 0);
    const measure = () => {
      const pages = grid.querySelector(PAGES);
      if (!pages) {
        grid.removeAttribute("data-wrap-pages");
        return;
      }
      const style = getComputedStyle(grid);
      const gaps = 2 * (parseFloat(style.columnGap) || 0);
      const available = grid.clientWidth
        - (parseFloat(style.paddingLeft) || 0)
        - (parseFloat(style.paddingRight) || 0)
        - gaps;
      grid.toggleAttribute(
        "data-wrap-pages",
        pagesNeedOwnRow({
          available,
          left: width(grid.querySelector(LEFT)),
          middle: width(pages),
          right: width(grid.querySelector(RIGHT)),
        }),
      );
    };
    const sizes = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    const watch = () => {
      if (!sizes) return;
      sizes.disconnect();
      sizes.observe(grid);
      for (const element of grid.querySelectorAll(`${PAGES}, ${LEFT}, ${RIGHT}`)) sizes.observe(element);
    };
    watch();
    measure();
    // A group coming or going (the pages once the plan loads, the
    // read-only badge, Undo and Redo) is measured at once.
    const changes = typeof MutationObserver === "undefined"
      ? null
      : new MutationObserver(() => {
        watch();
        measure();
      });
    changes?.observe(grid, { childList: true, subtree: true });
    return () => {
      sizes?.disconnect();
      changes?.disconnect();
      grid.removeAttribute("data-wrap-pages");
    };
  }, [grid, enabled]);
}
