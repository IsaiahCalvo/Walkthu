"use client";

import { useLayoutEffect, useRef, type RefObject } from "react";

/**
 * The one glide every drag-to-reorder list moves on (docs/suite/SUITE-RULES.md,
 * "Drag and drop"; the behaviour is Survey's src/reorder/dragMotion.js).
 *
 * While an item is held, the items it passes slide apart to open the gap it
 * will land in, and on release it settles into that gap on the same glide.
 * The look of the held item is `[data-drag-lifted]` in globals.css.
 */
export const DRAG_GLIDE_MS = 200;
export const DRAG_GLIDE_EASING = "cubic-bezier(0.33, 1, 0.68, 1)";
/** dnd-kit's useSortable `transition` option. */
export const DRAG_GLIDE = Object.freeze({
  duration: DRAG_GLIDE_MS,
  easing: DRAG_GLIDE_EASING,
});

export function prefersReducedMotion(
  win: Window | undefined = typeof window !== "undefined" ? window : undefined,
): boolean {
  return win?.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
}

/** The glide, or null (no transition at all) under reduced motion. */
export function dragGlide(win?: Window) {
  return prefersReducedMotion(win) ? null : DRAG_GLIDE;
}

type Box = { left: number; top: number };

/**
 * Draws `node` back at `from` and glides it to where it sits now. Uses the
 * `translate` property, so it adds to a transform the list sets itself
 * (dnd-kit's) instead of fighting it.
 */
export function glideFrom(node: HTMLElement, from: Box, win?: Window): Animation | null {
  if (typeof node.animate !== "function" || prefersReducedMotion(win)) return null;
  // A glide still running would be measured as the slot; end it first.
  running.get(node)?.cancel();
  const to = node.getBoundingClientRect();
  const dx = from.left - to.left;
  const dy = from.top - to.top;
  if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return null;
  const glide = node.animate(
    [{ translate: `${dx}px ${dy}px` }, { translate: "0px 0px" }],
    { duration: DRAG_GLIDE_MS, easing: DRAG_GLIDE_EASING },
  );
  running.set(node, glide);
  return glide;
}

const running = new WeakMap<HTMLElement, Animation>();

/**
 * The drop, for an item held in place (no DragOverlay). dnd-kit puts it in
 * its gap in one frame from wherever the pointer left it; this keeps the
 * box it was drawn at while held and glides it from there into the gap.
 * Give the returned ref to the element that moves.
 */
export function useDropGlide<T extends HTMLElement>(isDragging: boolean): RefObject<T | null> {
  const ref = useRef<T | null>(null);
  const held = useRef<Box | null>(null);
  useLayoutEffect(() => {
    const node = ref.current;
    if (isDragging) {
      if (node) {
        const rect = node.getBoundingClientRect();
        held.current = { left: rect.left, top: rect.top };
      }
      return;
    }
    const from = held.current;
    held.current = null;
    if (node && from) glideFrom(node, from);
  });
  return ref;
}

/**
 * For a list that reorders itself without moving the held item (the node
 * dock swaps as the pointer passes): each child marked `data-glide-key`
 * slides from its last place to its new one whenever `order` changes, so
 * neighbours never jump.
 */
export function useReorderGlide(
  containerRef: RefObject<HTMLElement | null>,
  order: string,
) {
  const last = useRef(new Map<string, Box>());
  const lastOrder = useRef(order);
  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const children = [...container.querySelectorAll<HTMLElement>("[data-glide-key]")];
    if (lastOrder.current !== order) {
      for (const child of children) {
        const from = last.current.get(child.dataset.glideKey ?? "");
        if (from) glideFrom(child, from);
      }
      lastOrder.current = order;
    }
    const next = new Map<string, Box>();
    for (const child of children) {
      // Where it is drawn now, so a second swap mid-glide starts from there.
      const rect = child.getBoundingClientRect();
      next.set(child.dataset.glideKey ?? "", { left: rect.left, top: rect.top });
    }
    last.current = next;
  });
}
