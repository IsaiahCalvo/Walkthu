// The tab strip glides when a tab opens or closes, when the Home tab narrows
// or widens, and when the strip scrolls to show the active tab (owner
// 2026-12-02: nothing gets pushed or shoved abruptly). How it moves is
// Survey's tabs/tabStripGlide.js, mirrored (KAL-966); this file says how
// Walkthru marks its tabs, and keeps the active tab in view.
//
// A drag, a wheel or a swipe cancels the glide (cancelTabFlip). Reduced
// motion: nothing plays, the strip changes at once.

import { createTabStripGlide } from "@/vendor/survey-viewer/src/tabs/tabStripGlide.js";

export type { TabRect, TabSnapshot } from "@/vendor/survey-viewer/src/tabs/tabStripGlide.js";

export const { snapshotTabs, cancelTabFlip, playTabFlip } = createTabStripGlide({
  tabs: "[data-walkthrough-id], [data-testid='tab-pill-home']",
  keyOf: (node) => node.dataset.walkthroughId ?? "__home__",
  closeButton: 'button[aria-label^="Close"]',
  strip: ["data-walkthrough-id", "data-testid", "data-active"],
});

/**
 * The scrollLeft that shows the active tab whole, or null when it already
 * shows. `leftInset` is the width pinned over the strip's left edge (the
 * Home tab), which hides whatever scrolls under it. Pure, so the rule is
 * tested without a browser.
 */
export function revealScrollLeft(
  scrollLeft: number,
  clientWidth: number,
  tabLeft: number,
  tabWidth: number,
  leftInset = 0,
): number | null {
  const right = tabLeft + tabWidth;
  const visibleLeft = tabLeft - leftInset;
  if (visibleLeft < scrollLeft) return Math.max(0, visibleLeft);
  if (right > scrollLeft + clientWidth) {
    // Too wide for the lane: show its start, where the name is.
    return Math.max(0, Math.min(right - clientWidth, visibleLeft));
  }
  return null;
}

/** Scroll the strip, in one step, so the active tab shows whole. */
export function revealActiveTab(scroller: HTMLElement | null) {
  const active = scroller?.querySelector<HTMLElement>('[data-active="true"]');
  if (!scroller || !active) return;
  const home = scroller.querySelector<HTMLElement>("[data-testid='tab-pill-home']");
  const next = revealScrollLeft(
    scroller.scrollLeft,
    scroller.clientWidth,
    active.offsetLeft,
    active.offsetWidth,
    home && home !== active ? home.offsetWidth : 0,
  );
  if (next !== null) scroller.scrollLeft = next;
}
