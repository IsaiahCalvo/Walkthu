"use client";

import { useLayoutEffect, useRef, type RefObject } from "react";
import { canGlide } from "@/lib/layout-glide";
import { EASE_OUT, MOTION_MS, prefersReducedMotion } from "@/lib/motion";
import { PANEL_GLIDE_ID, parseInset } from "@/lib/panel-glide";
import { isPhoneWidth } from "./use-phone-width";

/** Far enough past the rail's other sides that the clip never cuts its shadow or menus. */
const OPEN_SIDE = -9999;

/**
 * Whether a closing rail keeps its open width while its panel folds shut.
 * It does while the fold plays; under Reduce motion it closes at once.
 */
export function railHoldsOpenWidth(open: boolean, leaving: boolean) {
  return open || (leaving && !prefersReducedMotion());
}

function insetFor(edge: "left" | "right", amount: number) {
  const right = edge === "right" ? amount : OPEN_SIDE;
  const left = edge === "left" ? amount : OPEN_SIDE;
  return `inset(${OPEN_SIDE}px ${right}px ${OPEN_SIDE}px ${left}px)`;
}

/**
 * A side rail opens and closes in one glide without animating its width
 * (SUITE-RULES Motion: transform, opacity and clip only). Its width changes
 * at once on opening, and stays open while it closes (railHoldsOpenWidth);
 * a clip-path slides its free `edge` by `travel` px from the old place to
 * the new one on the panel time. On a phone the rail slides in whole
 * (globals.css, [data-phone-rail]), so this does nothing there.
 */
export function useRailEdgeGlide(
  ref: RefObject<HTMLElement | null>,
  open: boolean,
  leaving: boolean,
  edge: "left" | "right",
  travel: number,
) {
  // The last state glided to: nothing glides on mount, nor when an effect
  // re-runs with no change (Strict Mode runs each one twice).
  const shown = useRef(open);
  const glide = useRef<Animation | null>(null);

  useLayoutEffect(() => {
    if (shown.current === open) return;
    shown.current = open;
    const node = ref.current;
    const running = glide.current;
    // Turning back mid-glide starts from where the edge is drawn now.
    const current = running ? parseInset(node ? getComputedStyle(node).clipPath : null) : null;
    running?.cancel();
    glide.current = null;
    if (!node || !canGlide(node) || isPhoneWidth()) return;
    const from = current ? current[edge] : open ? travel : 0;
    const to = open ? 0 : travel;
    if (Math.abs(from - to) < 0.5) return;
    const anim = node.animate([{ clipPath: insetFor(edge, from) }, { clipPath: insetFor(edge, to) }], {
      duration: MOTION_MS.panel,
      easing: EASE_OUT,
      id: PANEL_GLIDE_ID,
      // Closing, the clip holds the strip's width until the rail takes it.
      fill: open ? "none" : "forwards",
    });
    glide.current = anim;
    anim.onfinish = () => {
      if (open && glide.current === anim) glide.current = null;
    };
  }, [open, edge, travel, ref]);

  // The closed width lands in this commit: the held clip has done its job.
  useLayoutEffect(() => {
    if (open || leaving) return;
    glide.current?.cancel();
    glide.current = null;
  }, [open, leaving]);
}
