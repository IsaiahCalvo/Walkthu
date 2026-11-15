"use client";

import {
  useCallback,
  useLayoutEffect,
  useRef,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from "react";
import { flushSync } from "react-dom";

// Drag a pinned tool along the pinned tools bar to move it (owner
// 2026-11-15, the same in Survey's PinnedToolsDock). The lifted tool follows
// the pointer, the others slide aside to open its slot, and on release every
// tool glides into its new place. A mouse or pen lifts the tool once it moves
// DRAG_START_PX; a finger holds it TOUCH_HOLD_MS first, so a quick swipe still
// scrolls the bar and a tap still picks the tool.

export const DRAG_START_PX = 6;
export const TOUCH_HOLD_MS = 300;
const SLIDE_MS = 180;
const SLIDE_EASING = "cubic-bezier(0.25, 0.55, 0.35, 1)";
const LIFT_SCALE = 1.08;

type Rect = { left: number; top: number; width: number; height: number };

/** Which slot a dragged tool lands in, from the pointer and the others' boxes. */
export function reorderIndexAt(
  pointer: { x: number; y: number },
  rects: readonly Rect[],
  vertical: boolean,
): number {
  let index = 0;
  for (const rect of rects) {
    const mid = vertical
      ? rect.top + rect.height / 2
      : rect.left + rect.width / 2;
    if ((vertical ? pointer.y : pointer.x) > mid) index += 1;
  }
  return index;
}

/**
 * How many slots the tool at `index` moves while the dragged one (from
 * `from`) would land at `to`, an index among the other tools: -1, 0 or 1.
 */
export function reorderShift(index: number, from: number, to: number): number {
  if (from < 0 || index === from) return 0;
  const among = index > from ? index - 1 : index;
  const final = among < to ? among : among + 1;
  return final - index;
}

const prefersReducedMotion = () =>
  typeof window !== "undefined" &&
  window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;

export function useFavoriteReorder({
  listRef,
  vertical,
  disabled,
  ids,
  move,
}: {
  listRef: RefObject<HTMLElement | null>;
  vertical: boolean;
  disabled: boolean;
  ids: readonly string[];
  move: (id: string, toIndex: number) => void;
}) {
  const suppressClickRef = useRef(false);
  const draggingRef = useRef(false);
  const latest = useRef({ vertical, disabled, ids, move });
  useLayoutEffect(() => {
    latest.current = { vertical, disabled, ids, move };
  });

  const slots = useCallback(
    () =>
      listRef.current
        ? [
            ...listRef.current.querySelectorAll<HTMLElement>(
              "[data-favorite-slot]",
            ),
          ]
        : [],
    [listRef],
  );

  // Commit a move, then glide every tool from where it was drawn.
  const glide = useCallback(
    (mutate: () => void) => {
      const before = new Map<string, DOMRect>();
      slots().forEach((el) => {
        before.set(el.dataset.favoriteSlot ?? "", el.getBoundingClientRect());
        el.style.transition = "none";
        el.style.removeProperty("transform");
        el.style.removeProperty("z-index");
      });
      flushSync(mutate);
      slots().forEach((el) => {
        el.style.removeProperty("transition");
        const was = before.get(el.dataset.favoriteSlot ?? "");
        if (!was || prefersReducedMotion() || typeof el.animate !== "function")
          return;
        const now = el.getBoundingClientRect();
        const dx = was.left - now.left;
        const dy = was.top - now.top;
        const lifted = Math.abs(was.width - now.width) > 0.5;
        if (Math.hypot(dx, dy) < 0.5 && !lifted) return;
        el.animate(
          [
            {
              transform: `translate(${dx}px, ${dy}px)${lifted ? ` scale(${LIFT_SCALE})` : ""}`,
            },
            { transform: "translate(0px, 0px)" },
          ],
          { duration: SLIDE_MS, easing: SLIDE_EASING },
        );
      });
    },
    [slots],
  );

  const onPointerDown = useCallback(
    (event: ReactPointerEvent<HTMLElement>, id: string) => {
      const { disabled: off } = latest.current;
      if (off || event.button !== 0) return;
      const list = listRef.current;
      const slotEl = event.currentTarget.closest<HTMLElement>(
        "[data-favorite-slot]",
      );
      if (!list || !slotEl) return;
      const touch = event.pointerType === "touch";
      const pointerId = event.pointerId;
      const startX = event.clientX;
      const startY = event.clientY;
      let active = false;
      let held = false;
      let timer = 0;
      let others: HTMLElement[] = [];
      let rects: DOMRect[] = [];
      let from = -1;
      let target = -1;
      let slot = 0;
      let scroll0 = { x: 0, y: 0 };
      const axis = () => (latest.current.vertical ? "translateY" : "translateX");

      const start = () => {
        const all = slots();
        from = all.indexOf(slotEl);
        if (from < 0) return false;
        others = all.filter((el) => el !== slotEl);
        rects = others.map((el) => el.getBoundingClientRect());
        const own = slotEl.getBoundingClientRect();
        const next = all[from + 1] ?? all[from - 1];
        const gap = next
          ? latest.current.vertical
            ? Math.abs(next.getBoundingClientRect().top - own.top) - own.height
            : Math.abs(next.getBoundingClientRect().left - own.left) - own.width
          : 0;
        slot = (latest.current.vertical ? own.height : own.width) + Math.max(0, gap);
        scroll0 = { x: list.scrollLeft, y: list.scrollTop };
        target = from;
        active = true;
        draggingRef.current = true;
        slotEl.style.zIndex = "2";
        others.forEach((el) => {
          el.style.transition = `transform ${SLIDE_MS}ms ${SLIDE_EASING}`;
        });
        return true;
      };

      const follow = (x: number, y: number) => {
        const vertical = latest.current.vertical;
        // A long bar scrolls under the tool: measure in its scrolled frame.
        const sx = list.scrollLeft - scroll0.x;
        const sy = list.scrollTop - scroll0.y;
        const offset = vertical ? y - startY + sy : x - startX + sx;
        slotEl.style.transform = `${axis()}(${offset}px) scale(${LIFT_SCALE})`;
        const next = reorderIndexAt({ x: x + sx, y: y + sy }, rects, vertical);
        if (next === target) return;
        target = next;
        others.forEach((el, i) => {
          const index = i >= from ? i + 1 : i;
          const shift = reorderShift(index, from, target);
          el.style.transform = shift ? `${axis()}(${shift * slot}px)` : "";
        });
      };

      // Once a finger's drag starts the page must not scroll under it.
      const blockScroll = (ev: TouchEvent) => {
        if (active && ev.cancelable) ev.preventDefault();
      };
      const end = (ev: PointerEvent | null, cancelled: boolean) => {
        if (ev && ev.pointerId !== pointerId) return;
        window.clearTimeout(timer);
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("pointercancel", onCancel);
        window.removeEventListener("touchmove", blockScroll);
        if (!active) return;
        active = false;
        suppressClickRef.current = true;
        window.setTimeout(() => {
          suppressClickRef.current = false;
          draggingRef.current = false;
        }, 0);
        const moved = !cancelled && target !== from;
        glide(() => {
          if (moved) latest.current.move(id, target);
        });
      };
      const onMove = (ev: PointerEvent) => {
        if (ev.pointerId !== pointerId) return;
        if (!active) {
          const dist = Math.hypot(ev.clientX - startX, ev.clientY - startY);
          if (touch) {
            // Moved before the hold finished: a scroll, not a drag.
            if (!held && dist > DRAG_START_PX) end(null, true);
            return;
          }
          if (dist < DRAG_START_PX || !start()) return;
        }
        follow(ev.clientX, ev.clientY);
      };
      const onUp = (ev: PointerEvent) => end(ev, false);
      const onCancel = (ev: PointerEvent) => end(ev, true);

      if (touch) {
        timer = window.setTimeout(() => {
          held = true;
          if (start()) follow(startX, startY);
        }, TOUCH_HOLD_MS);
        window.addEventListener("touchmove", blockScroll, { passive: false });
      }
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", onCancel);
    },
    [glide, listRef, slots],
  );

  // Alt+arrows move the focused tool a slot, with the same glide.
  const onKeyDown = useCallback(
    (event: ReactKeyboardEvent<HTMLElement>, id: string) => {
      if (!event.altKey || latest.current.disabled) return;
      const delta = (
        { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1 } as Record<
          string,
          number
        >
      )[event.key];
      if (!delta) return;
      event.preventDefault();
      const { ids: order } = latest.current;
      const index = order.indexOf(id);
      const to = Math.max(0, Math.min(order.length - 1, index + delta));
      if (index < 0 || to === index) return;
      glide(() => latest.current.move(id, to));
      const button = event.currentTarget;
      window.requestAnimationFrame(() => button.focus());
    },
    [glide],
  );

  return {
    onPointerDown,
    onKeyDown,
    /** True right after a drag, so its release does not also pick the tool. */
    shouldSuppressClick: () => suppressClickRef.current,
    isDragging: () => draggingRef.current,
  };
}
