import { useEffect, type RefObject } from "react";
import { KEYBOARD_MOTION_MS, keyboardEase, registerKeyboardPan } from "@/lib/keyboard-reveal";
import { prefersReducedMotion } from "@/lib/drag-motion";
import type { ViewerTransform } from "./viewer-transform";

/**
 * Lets the phone keyboard's reveal pan the plan (KAL-970). The plan has no
 * scroll range (pan and zoom are a transform), so a text box typed low on a
 * page sat under the keyboard. The reveal asks this to move the plan up by
 * just what the box needs, gliding with the keys, and pans it back down by
 * the same amount when typing ends. The zoom never changes. A finger on the
 * plan mid-glide stops the glide where it is.
 */
export function useKeyboardPan({
  viewportRef,
  transformRef,
  applyLiveTransform,
}: {
  viewportRef: RefObject<HTMLElement | null>;
  transformRef: RefObject<ViewerTransform>;
  applyLiveTransform: (next: ViewerTransform, options?: { immediate?: boolean }) => void;
}) {
  useEffect(() => {
    const host = viewportRef.current;
    if (!host) return;
    let frame: number | null = null;
    let target: number | null = null;
    const stop = (event?: Event) => {
      // A tap in the field being typed (moving the caret) is not a grab.
      const target_ = event?.target;
      if (target_ instanceof HTMLElement && (target_.isContentEditable || target_.closest("textarea, input"))) return;
      if (frame !== null) window.cancelAnimationFrame(frame);
      frame = null;
      target = null;
    };
    const unregister = registerKeyboardPan(host, {
      panBy(dy) {
        const current = transformRef.current;
        if (!current || !Number.isFinite(dy) || Math.abs(dy) < 0.5) return 0;
        const to = (target ?? current.ty) - dy;
        if (frame !== null) window.cancelAnimationFrame(frame);
        if (prefersReducedMotion(window)) {
          frame = null;
          target = null;
          applyLiveTransform({ ...current, ty: to }, { immediate: true });
          return dy;
        }
        target = to;
        const from = current.ty;
        const start = performance.now();
        const step = (now: number) => {
          const progress = Math.min(1, (now - start) / KEYBOARD_MOTION_MS);
          const ty = from + (to - from) * keyboardEase(progress);
          const done = progress >= 1;
          applyLiveTransform({ ...transformRef.current, ty }, done ? { immediate: true } : undefined);
          if (done) {
            frame = null;
            target = null;
          } else {
            frame = window.requestAnimationFrame(step);
          }
        };
        frame = window.requestAnimationFrame(step);
        return dy;
      },
      pending() {
        const current = transformRef.current;
        return target === null || !current ? 0 : current.ty - target;
      },
    });
    host.addEventListener("pointerdown", stop, true);
    return () => {
      stop();
      host.removeEventListener("pointerdown", stop, true);
      unregister();
    };
  }, [viewportRef, transformRef, applyLiveTransform]);
}
