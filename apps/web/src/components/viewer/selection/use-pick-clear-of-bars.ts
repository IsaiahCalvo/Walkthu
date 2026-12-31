import { useEffect, type RefObject } from "react";
import { occludedViewerBounds } from "@/lib/keep-on-screen";
import { phoneFootInset } from "@/lib/phone-foot-inset";
import { isPhoneLayout } from "@/lib/phone-layout";
import { PICK_CLEAR_WAIT_MS, boxRound, scrollToClear } from "@/vendor/survey-viewer/src/utils/pickClearOfBars.js";
import { startPageGlide } from "@/vendor/survey-viewer/src/utils/pageScrollGlide.js";
import { DOCKED_BAR_GAP } from "@/vendor/survey-viewer/src/utils/selectionBarDock";
import { selectionParts, toolbarSelection } from "./clear-menu-placement";

/** As `--motion-panel`. */
const GLIDE_MS = 200;

const isTyping = (element: Element | null) =>
  element instanceof HTMLElement && (element.isContentEditable || element.matches("input, textarea"));

/** Which marks are picked: the one framed, or the ink of all of them. */
const pickedKey = (host: Element) =>
  Array.from(host.querySelectorAll("[data-stroke-selection], [data-picked-ink]"), (part) =>
    part.getAttribute("data-stroke-selection") ?? part.closest("[data-annotation-id]")?.getAttribute("data-annotation-id")).join();

/** How far to scroll to bring the picked marks out from under the bars. */
export function pickClearScroll(bar: HTMLElement, frame: Element) {
  const page = frame.closest("[data-page-key]");
  const rects = [...selectionParts(frame), ...(page?.querySelectorAll("[data-box-move-grip]") ?? [])]
    .map((part) => part.getBoundingClientRect())
    .filter((rect) => rect.width > 0 || rect.height > 0);
  const area = occludedViewerBounds(frame);
  // Where the bar stands, or will: a mark wholly under it has none yet.
  const bottom = area.bottom - phoneFootInset() - DOCKED_BAR_GAP - bar.offsetHeight;
  return scrollToClear(boxRound(rects), { ...area, bottom });
}

/**
 * On a phone a mark just picked by a finger glides out from under the settings
 * row and the bars at the foot, by just what it takes (Survey's
 * SelectionQuickBar.jsx and utils/pickClearOfBars.js, KAL-1065). Once per
 * pick; the next press calls it off.
 */
export function usePickClearOfBars(viewportRef: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const host = viewportRef.current;
    if (!host) return;
    let timer = 0;
    let glides: ReturnType<typeof startPageGlide>[] = [];
    let before = "";
    const clear = () => {
      const picked = pickedKey(host);
      const scroller = host.querySelector<HTMLElement>('[data-mobile-pdf-surface="true"]');
      if (!scroller || !picked || picked === before || !isPhoneLayout() || isTyping(document.activeElement)) return;
      for (const bar of document.querySelectorAll<HTMLElement>("[data-selection-quick-bar]")) {
        const frame = toolbarSelection(bar);
        if (!frame || !bar.offsetHeight || !host.contains(frame)) continue;
        const by = pickClearScroll(bar, frame);
        if (by.top) glides.push(startPageGlide({ el: scroller, to: scroller.scrollTop + by.top, durationMs: GLIDE_MS }));
        if (by.left) glides.push(startPageGlide({ el: scroller, axis: "left", to: scroller.scrollLeft + by.left, durationMs: GLIDE_MS }));
        return;
      }
    };
    const stop = () => {
      window.clearTimeout(timer);
      glides.forEach((glide) => glide?.cancel("pointer"));
      glides = [];
    };
    const onDown = (event: PointerEvent) => {
      stop();
      if (event.isPrimary) before = pickedKey(host);
    };
    const onUp = (event: PointerEvent) => {
      if (!event.isPrimary || !(event.target instanceof Element) || !host.contains(event.target)) return;
      window.clearTimeout(timer);
      timer = window.setTimeout(clear, PICK_CLEAR_WAIT_MS);
    };
    window.addEventListener("pointerdown", onDown, true);
    window.addEventListener("pointerup", onUp, true);
    return () => {
      stop();
      window.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("pointerup", onUp, true);
    };
  }, [viewportRef]);
}
