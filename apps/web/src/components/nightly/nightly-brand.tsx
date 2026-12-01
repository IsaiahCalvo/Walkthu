"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { NIGHTLY_COLOR, NIGHTLY_NAME } from "@/lib/release-channel";

const TAB_STRIP_SELECTOR = '[data-testid="tab-strip"]';
const TAB_PILL_SELECTOR =
  '[data-testid="tab-pill-home"], [data-testid="tab-pill-walkthrough"]';
const AVATAR_SELECTOR = '[data-testid="avatar-menu"]';
const DEFAULT_PILL_WIDTH = 60;
const TAB_CLEARANCE_PX = 12;

const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;

export type NightlyPillPlacement =
  | { kind: "center" }
  | { kind: "offset"; left: number }
  | { kind: "hidden" };

/**
 * Keep the floating Nightly pill off every tab title and right-side tab bar
 * control. Prefer viewport center when clear; otherwise sit in the empty space
 * between the last tab and the avatar menu; hide when tabs fill the bar.
 */
export function computeNightlyPillPlacement({
  viewportWidth,
  pillWidth,
  tabsRight,
  rightBound,
  clearance = TAB_CLEARANCE_PX,
}: {
  viewportWidth: number;
  pillWidth: number;
  tabsRight: number;
  rightBound: number;
  clearance?: number;
}): NightlyPillPlacement {
  if (viewportWidth <= 0 || pillWidth <= 0 || rightBound <= 0) {
    return { kind: "center" };
  }
  const gapLeft = tabsRight + clearance;
  const gapRight = rightBound - clearance;
  const centerLeft = (viewportWidth - pillWidth) / 2;
  const centerRight = centerLeft + pillWidth;
  if (centerLeft >= gapLeft && centerRight <= gapRight) {
    return { kind: "center" };
  }
  if (gapRight - gapLeft >= pillWidth) {
    return {
      kind: "offset",
      left: Math.round(gapLeft + (gapRight - gapLeft - pillWidth) / 2),
    };
  }
  return { kind: "hidden" };
}

function samePlacement(
  a: NightlyPillPlacement,
  b: NightlyPillPlacement,
): boolean {
  if (a.kind !== b.kind) return false;
  return a.kind !== "offset" || (b.kind === "offset" && a.left === b.left);
}

function measureTabStripPlacement(
  strip: HTMLElement,
  viewportWidth: number,
  pillWidth: number,
): NightlyPillPlacement {
  const stripRect = strip.getBoundingClientRect();
  if (stripRect.width <= 0) return { kind: "center" };

  const scroller = strip.firstElementChild as HTMLElement | null;
  const scrollerRect = scroller?.getBoundingClientRect();
  const scrollerRight =
    scrollerRect && scrollerRect.width > 0 ? scrollerRect.right : stripRect.right;

  const avatar = strip.querySelector<HTMLElement>(AVATAR_SELECTOR);
  const avatarRect = avatar?.getBoundingClientRect();
  const rightBound =
    avatarRect && avatarRect.width > 0
      ? Math.min(scrollerRight, avatarRect.left)
      : scrollerRight;

  // When the tab strip overflows horizontally, tabs fill the bar end to end.
  if (scroller && scroller.scrollWidth > scroller.clientWidth + 1) {
    return { kind: "hidden" };
  }

  let maxTabRight = stripRect.left;
  const tabs = strip.querySelectorAll<HTMLElement>(TAB_PILL_SELECTOR);
  for (const tab of tabs) {
    const rect = tab.getBoundingClientRect();
    if (rect.width > 0) {
      maxTabRight = Math.max(maxTabRight, rect.right);
    }
  }
  const tabsRight = Math.min(scrollerRight, maxTabRight);

  return computeNightlyPillPlacement({
    viewportWidth,
    pillWidth,
    tabsRight,
    rightBound,
  });
}

// Walkthrough Nightly shares the live database, so it must never pass for the
// normal app: a thin violet line with a "Nightly" tag on every screen. Both
// ignore clicks so they never get in the way of the app under them. On a
// phone, narrow window with an open walk tab, short landscape screen, or a
// desktop tab bar filled with open tabs, the pill moves into empty tab-bar
// space or hides so the line alone marks Nightly without covering tab titles.
export function NightlyBrand() {
  const badgeRef = useRef<HTMLDivElement>(null);
  const measuredWidthRef = useRef(DEFAULT_PILL_WIDTH);
  const [placement, setPlacement] = useState<NightlyPillPlacement>({
    kind: "center",
  });

  useIsomorphicLayoutEffect(() => {
    let strip: HTMLElement | null = null;
    let stripMutationObserver: MutationObserver | null = null;
    let stripRemovalObserver: MutationObserver | null = null;
    let stripResizeObserver: ResizeObserver | null = null;
    let bodyObserver: MutationObserver | null = null;

    const detachStrip = () => {
      stripMutationObserver?.disconnect();
      stripMutationObserver = null;
      stripRemovalObserver?.disconnect();
      stripRemovalObserver = null;
      stripResizeObserver?.disconnect();
      stripResizeObserver = null;
      strip = null;
      observeBodyForStrip();
    };

    const measure = () => {
      const badge = badgeRef.current;
      if (badge && badge.offsetWidth > 0) {
        measuredWidthRef.current = badge.offsetWidth;
      }

      if (strip && !strip.isConnected) {
        detachStrip();
      }
      if (!strip) {
        const found = document.querySelector<HTMLElement>(TAB_STRIP_SELECTOR);
        if (found) {
          attachStrip(found);
        }
      }

      if (!strip) {
        setPlacement((prev) =>
          prev.kind === "center" ? prev : { kind: "center" },
        );
        return;
      }

      const next = measureTabStripPlacement(
        strip,
        window.innerWidth,
        measuredWidthRef.current,
      );
      setPlacement((prev) => (samePlacement(prev, next) ? prev : next));
    };

    const attachStrip = (el: HTMLElement) => {
      strip = el;
      bodyObserver?.disconnect();
      bodyObserver = null;

      if (typeof MutationObserver !== "undefined") {
        stripMutationObserver = new MutationObserver(measure);
        stripMutationObserver.observe(el, {
          childList: true,
          subtree: true,
          characterData: true,
        });

        // Watch only direct childList changes on ancestors so unmount (e.g.
        // sign-out) is caught without firing on canvas/viewer DOM mutations.
        stripRemovalObserver = new MutationObserver(() => {
          if (strip && !strip.isConnected) {
            measure();
          }
        });
        let ancestor = el.parentElement;
        while (ancestor) {
          stripRemovalObserver.observe(ancestor, { childList: true });
          ancestor = ancestor.parentElement;
        }
      }

      if (typeof ResizeObserver !== "undefined") {
        stripResizeObserver = new ResizeObserver(measure);
        stripResizeObserver.observe(el);
        if (el.firstElementChild instanceof HTMLElement) {
          stripResizeObserver.observe(el.firstElementChild);
        }
        if (badgeRef.current) {
          stripResizeObserver.observe(badgeRef.current);
        }
      }
    };

    const observeBodyForStrip = () => {
      if (
        bodyObserver ||
        typeof MutationObserver === "undefined" ||
        !document.body
      ) {
        return;
      }
      bodyObserver = new MutationObserver(() => {
        if (document.querySelector(TAB_STRIP_SELECTOR)) {
          measure();
        }
      });
      bodyObserver.observe(document.body, { childList: true, subtree: true });
    };

    measure();
    if (!strip) {
      observeBodyForStrip();
    }
    window.addEventListener("resize", measure);

    return () => {
      window.removeEventListener("resize", measure);
      stripMutationObserver?.disconnect();
      stripRemovalObserver?.disconnect();
      stripResizeObserver?.disconnect();
      bodyObserver?.disconnect();
    };
  }, []);

  const positionClass =
    placement.kind === "center"
      ? "left-1/2 -translate-x-1/2"
      : placement.kind === "hidden"
        ? "hidden"
        : "";

  return (
    <>
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 z-[2147483646] h-[3px] print:hidden"
        style={{ top: "env(safe-area-inset-top, 0px)", background: NIGHTLY_COLOR }}
      />
      <div
        ref={badgeRef}
        role="note"
        aria-label={`${NIGHTLY_NAME}: test copy with unfinished features`}
        className={`pointer-events-none fixed z-[2147483646] rounded-b-[6px] px-2 pb-[2px] pt-px text-[10px] font-semibold uppercase leading-[14px] tracking-[0.04em] text-white max-sm:rounded-b-[5px] max-sm:px-1.5 max-sm:pb-px max-sm:pt-0 max-sm:text-[8px] max-sm:leading-[9px] max-sm:[html:has([data-testid=tab-strip])_&]:hidden max-sm:[html:has([data-testid=global-workspace-panel])_&]:hidden max-md:[html:has([data-testid=tab-pill-walkthrough])_&]:hidden [@media(max-height:640px)]:[html:has([data-testid=global-workspace-panel])_&]:hidden [@media(max-height:640px)]:[html:has([data-testid=tab-pill-walkthrough])_&]:hidden print:hidden${positionClass ? ` ${positionClass}` : ""}`}
        style={{
          top: "calc(env(safe-area-inset-top, 0px) + 3px)",
          background: NIGHTLY_COLOR,
          ...(placement.kind === "offset" ? { left: `${placement.left}px` } : {}),
        }}
      >
        Nightly
      </div>
    </>
  );
}
