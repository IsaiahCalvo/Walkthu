"use client";

import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { canGlide, fadeIn } from "@/lib/layout-glide";
import { EASE_OUT, MOTION_MS } from "@/lib/motion";
import { isPhoneLayout } from "@/lib/phone-layout";
import { phoneDockSelector } from "@/components/viewer/phone-dock-store";
import { afterExit } from "@/vendor/survey-viewer/src/utils/safariFirstFrames.js";

/**
 * Switching tabs fades the new tab's surface in over the old one, on
 * --motion-panel, instead of cutting (owner 2026-12-02: nothing jumps). The
 * tab surfaces are stacked layers in one box (tab-shell.tsx), so the old one
 * simply stays drawn underneath, out of reach (no clicks, hidden from
 * assistive tech), while the new one fades in on top; then it hides as
 * before. Reduce motion, or a browser with no Web Animations: the switch cuts
 * as it always did.
 *
 * On a phone, Home and a walkthrough are two screens, not two tabs, so the
 * switch between them slides as an iPhone app's does (Drawboard, KAL-963;
 * Survey src/mobile/screenSlide.js): opening a walkthrough slides it in from
 * the right over Home, which drifts left and dims; going back slides it out
 * to the right and Home comes back from under it. Pass `homeKey` (the layer
 * that holds Home) for this. Walkthrough to walkthrough still fades. So does
 * a walkthrough opened straight from a link (`homeDrawn` false): Home was never
 * on screen, and its own loading screen must not slide in over itself.
 *
 * Returns the key of the layer that is still leaving, or null. Give every
 * layer `data-tab-layer={key}`.
 */
type Slide = "push" | "pop" | null;

/** The screen slide's shape, as Survey's (src/styles/motion.css, KAL-963). */
const SLIDE_SHADOW = "-8px 0 24px rgb(0 0 0 / 0.28)";
const SLIDE_UNDER_SHIFT = "-30%";
const SLIDE_UNDER_DIM = 0.7;

export function useLayerFadeOver(
  activeKey: string,
  hostRef: RefObject<HTMLElement | null>,
  homeKey?: string,
  homeDrawn = true,
): string | null {
  const [lastKey, setLastKey] = useState(activeKey);
  const [leavingKey, setLeavingKey] = useState<string | null>(null);
  const [slide, setSlide] = useState<Slide>(null);
  if (activeKey !== lastKey) {
    setLastKey(activeKey);
    const moves = canGlide(hostRef.current);
    setLeavingKey(moves ? lastKey : null);
    const next = moves ? slideBetween(lastKey, activeKey, homeKey) : null;
    setSlide(next === "push" && !homeDrawn ? null : next);
  }
  useEffect(() => {
    if (leavingKey === null) return;
    const time = slideTime(slide) ?? MOTION_MS.panel;
    return afterExit(() => setLeavingKey(null), time);
  }, [leavingKey, slide]);

  const firstRun = useRef(true);
  useLayoutEffect(() => {
    if (firstRun.current) {
      firstRun.current = false;
      return;
    }
    const host = hostRef.current;
    if (!host) return;
    const layers = Array.from(host.children) as HTMLElement[];
    const coming = layers.find((layer) => layer.dataset.tabLayer === activeKey);
    if (!coming) return;
    const going = leavingKey
      ? layers.find((layer) => layer.dataset.tabLayer === leavingKey)
      : undefined;
    if (slide && going) slideLayers(slide, coming, going);
    else fadeIn(coming, MOTION_MS.panel);
    // Runs once per switch: leavingKey and slide are set in the same render
    // as activeKey.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeKey, hostRef]);
  return leavingKey === activeKey ? null : leavingKey;
}

/** Push when leaving Home on a phone, pop when coming back to it; else none. */
export function slideBetween(fromKey: string, toKey: string, homeKey?: string): Slide {
  if (homeKey === undefined || fromKey === toKey || !isPhoneLayout()) return null;
  if (fromKey === homeKey) return "push";
  if (toKey === homeKey) return "pop";
  return null;
}

/**
 * The walkthrough on its way back out to Home, or null. It counts as the one on
 * screen until it is gone: its bars, Nodes and bottom dock hang on that, and
 * taking them away as the slide began re-laid the page while it moved.
 */
export function screenSlidingOut(leavingKey: string | null, activeKey: string, homeKey: string): string | null {
  return leavingKey !== null && slideBetween(leavingKey, activeKey, homeKey) === "pop" ? leavingKey : null;
}

function slideTime(slide: Slide): number | null {
  if (slide === "push") return MOTION_MS.screen;
  if (slide === "pop") return MOTION_MS.screenExit;
  return null;
}

function slideLayers(slide: "push" | "pop", coming: HTMLElement, going: HTMLElement) {
  const options = { easing: EASE_OUT, duration: slideTime(slide) ?? MOTION_MS.screen };
  const under = [
    { transform: "translateX(0)", opacity: 1 },
    { transform: `translateX(${SLIDE_UNDER_SHIFT})`, opacity: SLIDE_UNDER_DIM },
  ];
  if (slide === "push") {
    // The walkthrough slides in on top (layerPresence lifts the active layer).
    coming.animate(
      [
        { transform: "translateX(100%)", boxShadow: SLIDE_SHADOW },
        { transform: "translateX(0)", boxShadow: SLIDE_SHADOW },
      ],
      options,
    );
    going.animate(under, options);
    slideDock(coming, slide, options);
    return;
  }
  // Back: the walkthrough leaves on top, so it is held above Home for the slide.
  going.animate(
    [
      { transform: "translateX(0)", boxShadow: SLIDE_SHADOW, zIndex: 2 },
      { transform: "translateX(100%)", boxShadow: SLIDE_SHADOW, zIndex: 2 },
    ],
    options,
  );
  coming.animate([...under].reverse(), options);
  slideDock(going, slide, options);
}

/** The phone's bottom dock stands on the page body, outside its layer: it goes along. */
function slideDock(layer: HTMLElement, slide: "push" | "pop", options: KeyframeAnimationOptions) {
  const key = layer.dataset.tabLayer;
  const dock = key ? document.querySelector<HTMLElement>(phoneDockSelector(key)) : null;
  if (!dock) return;
  dock.inert = slide === "pop";
  const path = [{ transform: "translateX(0)" }, { transform: "translateX(100%)" }];
  dock.animate(slide === "pop" ? path : path.reverse(), options);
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

/**
 * Firefox lays a skipped part out again for every box read in it (6 ms each,
 * where the others do it once), so one look over the page's buttons with Home
 * behind a walk held it still for seconds. There Home is only hidden.
 */
const SKIPS_WELL = typeof CSS === "undefined" || !CSS.supports?.("-moz-appearance", "none");

/** What hides Home behind a walk, on top of `visibility`. */
export const HOME_NOT_DRAWN = SKIPS_WELL ? ({ contentVisibility: "hidden" } as const) : undefined;

/**
 * Home's layer. Behind a walk it is not laid out or styled at all: with 770
 * files its rows made every change to the whole page (a drag's cursor, a
 * panel) cost 40 ms where the walk alone costs 12. It keeps its rows, its
 * words and its scroll, and `visibility` still hides it where a browser does
 * not know the other rule.
 */
export function homeLayerPresence(key: string, activeKey: string, leavingKey: string | null) {
  const layer = layerPresence(key, activeKey, leavingKey);
  return layer.style.visibility === "hidden"
    ? { ...layer, style: { ...layer.style, ...HOME_NOT_DRAWN } }
    : layer;
}
