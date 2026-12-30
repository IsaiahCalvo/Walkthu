"use client";

import { useCallback, type RefObject } from "react";

const PAGE_AREA = "[data-mobile-pdf-surface]";

/**
 * A wheel over a bar that floats on the page scrolls (or, with Ctrl or Cmd,
 * zooms) the page under it, as in Survey (SelectionQuickBar.jsx). The bar hangs
 * on the document's body, so on its own the wheel would reach nothing.
 */
export function wheelThrough(bar: HTMLElement): () => void {
  const onWheel = (event: WheelEvent) => {
    // The page may stand in an inner scroller of the marked area, or be it.
    // A walk in a tab that is not shown has an area too: take the one in view.
    const area = [...bar.ownerDocument.querySelectorAll<HTMLElement>(PAGE_AREA)].find(
      (el) => el.clientWidth > 0 && !el.closest("[inert]"),
    );
    const page = area?.querySelector<HTMLElement>(PAGE_AREA) ?? area;
    if (!page) return;
    event.preventDefault();
    if (event.ctrlKey || event.metaKey) {
      page.dispatchEvent(new WheelEvent("wheel", event));
      return;
    }
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? page.clientHeight : 1;
    page.scrollBy({ left: event.deltaX * unit, top: event.deltaY * unit });
  };
  bar.addEventListener("wheel", onWheel, { passive: false });
  return () => bar.removeEventListener("wheel", onWheel);
}

/** The ref to give the bar: it also fills the bar's own `ref`. */
export function useWheelThrough(ref: RefObject<HTMLDivElement | null>) {
  return useCallback(
    (bar: HTMLDivElement | null) => {
      ref.current = bar;
      if (!bar) return undefined;
      const stop = wheelThrough(bar);
      return () => {
        ref.current = null;
        stop();
      };
    },
    [ref],
  );
}
