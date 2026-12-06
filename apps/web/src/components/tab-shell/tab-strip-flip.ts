// The tab strip glides when a tab opens or closes, when the Home tab narrows
// or widens, and when the strip scrolls to show the active tab (owner
// 2026-12-02: nothing gets pushed or shoved abruptly). Drawing tabs share the
// strip's width (flex), so one tab coming or going resizes the others in one
// frame. This plays that change as one glide over --motion-panel, by FLIP,
// as Survey's tabs/tabStripFlip.js does:
//
//  - every tab that stays slides from where it was drawn on screen to its new
//    place (`translate` only: widths are never animated). Positions are read
//    in viewport terms, so a scroll to the active tab, or a scroll the browser
//    clamps after a close, is part of the same glide;
//  - a tab that got wider shows its old width and opens to the new one
//    (clip-path); one that got narrower keeps the room it lost with a strip
//    of its own fill (globals.css, [data-tab-filling]::after) that folds away
//    while its neighbour slides up to it, so no gap opens;
//  - a new tab grows in from its left edge and fades in;
//  - a closed tab is copied, laid where it was drawn, and shrinks out the
//    same way while its neighbours slide into its space.
//
// A drag, a wheel or a swipe cancels the glide (cancelTabFlip). Reduced
// motion: nothing plays, the strip changes at once.

import { EASE_OUT, MOTION_MS, prefersReducedMotion } from "@/lib/motion";

const MOVE_ID = "tab-flip-move";
const SIZE_ID = "tab-flip-size";
const FILL_ID = "tab-flip-fill";
const OWN_IDS = new Set([MOVE_ID, SIZE_ID, FILL_ID]);

export type TabRect = { viewLeft: number; width: number; node: HTMLElement };
export type TabSnapshot = Map<string, TabRect>;

const tabNodes = (scroller: HTMLElement) =>
  Array.from(
    scroller.querySelectorAll<HTMLElement>("[data-walkthrough-id], [data-testid='tab-pill-home']"),
  );
const keyOf = (node: HTMLElement) => node.dataset.walkthroughId ?? "__home__";
const closeButtonOf = (node: HTMLElement) =>
  node.querySelector<HTMLElement>(':scope > button[aria-label^="Close"]');

function stopFill(node: HTMLElement) {
  node.removeAttribute("data-tab-filling");
  node.style.removeProperty("--tab-flip-fill");
}

function cancelGlide(node: HTMLElement) {
  node.getAnimations?.({ subtree: true }).forEach((anim) => {
    if (OWN_IDS.has(anim.id)) anim.cancel();
  });
  stopFill(node);
}

/**
 * Where each tab is drawn now, a glide included, so a glide already running
 * hands over from where it is. Read during the render that changes the
 * strip, before React commits it.
 */
export function snapshotTabs(scroller: HTMLElement | null): TabSnapshot | null {
  if (!scroller) return null;
  const rects: TabSnapshot = new Map();
  for (const node of tabNodes(scroller)) {
    const rect = node.getBoundingClientRect();
    rects.set(keyOf(node), { viewLeft: rect.left, width: rect.width, node });
  }
  return rects;
}

/** Stop every glide on the strip at once (a drag, a wheel, a swipe). */
export function cancelTabFlip(scroller: HTMLElement | null) {
  if (!scroller) return;
  tabNodes(scroller).forEach(cancelGlide);
}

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

/** Play the glide from `before` (snapshotTabs) to the strip as laid out now. */
export function playTabFlip(scroller: HTMLElement | null, before: TabSnapshot | null) {
  if (!scroller || !before || prefersReducedMotion()) return;
  if (typeof Element === "undefined" || typeof Element.prototype.animate !== "function") return;
  const duration = MOTION_MS.panel;
  const timing: KeyframeAnimationOptions = { duration, easing: EASE_OUT };
  const seen = new Set<string>();
  for (const node of tabNodes(scroller)) {
    const key = keyOf(node);
    seen.add(key);
    // A glide still running is replaced; its start was read in the snapshot.
    cancelGlide(node);
    const old = before.get(key);
    if (!old) {
      node.animate(
        [
          { clipPath: "inset(0 100% 0 0)", opacity: 0 },
          { clipPath: "inset(0 0 0 0)", opacity: 1 },
        ],
        timing,
      );
      continue;
    }
    const now = node.getBoundingClientRect();
    const dx = old.viewLeft - now.left;
    if (Math.abs(dx) >= 0.5) {
      const anim = node.animate([{ translate: `${dx}px 0` }, { translate: "0 0" }], timing);
      anim.id = MOVE_ID;
    }
    const change = now.width - old.width;
    if (change >= 0.5) {
      const anim = node.animate(
        [{ clipPath: `inset(0 ${change}px 0 0)` }, { clipPath: "inset(0 0 0 0)" }],
        timing,
      );
      anim.id = SIZE_ID;
    } else if (change <= -0.5) {
      const lost = -change;
      node.style.setProperty("--tab-flip-fill", `${lost}px`);
      node.setAttribute("data-tab-filling", "");
      let fill: Animation | null = null;
      try {
        fill = node.animate([{ transform: "scaleX(1)" }, { transform: "scaleX(0)" }], {
          ...timing,
          pseudoElement: "::after",
        });
        fill.id = FILL_ID;
      } catch {
        // No pseudo-element animation here: the strip goes at the end.
      }
      const done = () => stopFill(node);
      if (fill) {
        fill.onfinish = done;
        fill.oncancel = done;
      } else {
        window.setTimeout(done, duration);
      }
      // Its X starts where it was drawn and rides in with the fold.
      const close = closeButtonOf(node);
      if (close) {
        const ride = close.animate([{ translate: `${lost}px 0` }, { translate: "0 0" }], timing);
        ride.id = FILL_ID;
      }
    }
  }
  // A closed tab: a lifeless copy shrinks out where it was. It lies in a
  // frame over the scroller but outside it, so it never adds to the scroll
  // width, and the frame clips it to the strip's visible lane.
  const layer = scroller.parentElement;
  if (!layer) return;
  const gone = [...before].filter(([key, old]) => !seen.has(key) && old.node);
  if (gone.length === 0) return;
  const layerBox = layer.getBoundingClientRect();
  const laneBox = scroller.getBoundingClientRect();
  const frame = document.createElement("div");
  frame.setAttribute("aria-hidden", "true");
  frame.setAttribute("data-tab-ghost-frame", "");
  Object.assign(frame.style, {
    position: "absolute",
    top: `${laneBox.top - layerBox.top}px`,
    left: `${laneBox.left - layerBox.left}px`,
    width: `${laneBox.width}px`,
    height: `${laneBox.height}px`,
    overflow: "hidden",
    pointerEvents: "none",
    zIndex: "1",
  });
  layer.appendChild(frame);
  let left = gone.length;
  for (const [, old] of gone) {
    const ghost = old.node.cloneNode(true) as HTMLElement;
    for (const name of ["data-walkthrough-id", "data-testid", "data-active", "data-tab-filling", "id"]) {
      ghost.removeAttribute(name);
    }
    ghost.setAttribute("inert", "");
    ghost.setAttribute("data-tab-ghost", "");
    Object.assign(ghost.style, {
      position: "absolute",
      top: "0px",
      left: `${old.viewLeft - laneBox.left}px`,
      width: `${old.width}px`,
      minWidth: "0px",
      maxWidth: "none",
      transform: "none",
      translate: "none",
      pointerEvents: "none",
    });
    frame.appendChild(ghost);
    const anim = ghost.animate(
      [
        { clipPath: "inset(0 0 0 0)", opacity: 1 },
        { clipPath: "inset(0 100% 0 0)", opacity: 0 },
      ],
      { ...timing, fill: "forwards" },
    );
    const drop = () => {
      ghost.remove();
      left -= 1;
      if (left === 0) frame.remove();
    };
    anim.onfinish = drop;
    anim.oncancel = drop;
  }
}
