"use client";

import { useLayoutEffect, useState } from "react";
import { planTopBar, widestSubtoolsWidth } from "@/vendor/survey-viewer/src/utils/responsiveToolbar.js";

/** The longest set of tools: Measure's, with its scale button and the Ruler. */
export const WIDEST_SET = 10;

/**
 * Where the tool row starts, from the left edge of its own column: Survey's
 * rule (responsiveToolbar.js planTopBar). Draw to Insert stand on the middle
 * of the bar, with room kept at their right for the longest set, so a set
 * that comes in never moves them. Null until it is measured, or when off.
 */
export function useToolRowPlace(grid: HTMLElement | null, enabled: boolean): number | null {
  const [left, setLeft] = useState<number | null>(null);
  useLayoutEffect(() => {
    if (!grid || !enabled) return undefined;
    const row = grid.querySelector<HTMLElement>('[data-testid="viewer-tool-row"]');
    const column = row?.parentElement;
    const history = grid.querySelector(".viewer-toolbar-history");
    const actions = grid.querySelector(".viewer-toolbar-actions");
    const groups = row?.querySelectorAll<HTMLElement>("[data-tool-group]");
    if (!row || !column || !history || !actions || !groups?.length) return undefined;
    const measure = () => {
      const bar = grid.getBoundingClientRect();
      // The bar is hidden (another tab is open): keep the place it had.
      if (!bar.width) return;
      const rowLeft = row.getBoundingClientRect().left;
      const first = groups[0]!.getBoundingClientRect();
      const last = groups[groups.length - 1]!.getBoundingClientRect();
      const gap = parseFloat(getComputedStyle(row).columnGap) || 0;
      const leftBlockWidth = first.left - rowLeft;
      const place = planTopBar({
        barWidth: bar.width,
        startRight: history.getBoundingClientRect().right - bar.left,
        leftBlockWidth,
        exportLeft: actions.getBoundingClientRect().left - bar.left,
        clusterWidth: last.right - first.left,
        // Survey's sum counts the rule before the set at 6px gaps; a tablet's are wider.
        loadoutReserve: widestSubtoolsWidth(gap, WIDEST_SET) + 2 * Math.max(0, gap - 6),
        edgeClearance: Math.max(8, gap),
      });
      setLeft(Math.max(0, Math.round(place.clusterLeft - leftBlockWidth - (column.getBoundingClientRect().left - bar.left))));
    };
    measure();
    if (typeof ResizeObserver === "undefined") return undefined;
    const sizes = new ResizeObserver(measure);
    for (const element of [grid, history, actions, groups[0]!]) sizes.observe(element);
    return () => sizes.disconnect();
  }, [grid, enabled]);
  return enabled ? left : null;
}
