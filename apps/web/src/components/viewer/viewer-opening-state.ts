import { useLayoutEffect, useState, type RefObject } from "react";

export function readViewerOpeningState(viewport: HTMLElement): "loading" | "ready" | "error" {
  if (viewport.querySelector('[role="alert"], [data-state="missing-url"]')) return "error";
  if (viewport.dataset.viewerPositioned !== "true") return "loading";
  const bounds = viewport.getBoundingClientRect();
  const visible = Array.from(viewport.querySelectorAll<HTMLElement>("[data-page-key]")).filter(page => {
    const box = page.getBoundingClientRect();
    return box.width > 0 && box.height > 0 && box.right > bounds.left && box.left < bounds.right && box.bottom > bounds.top && box.top < bounds.bottom;
  });
  if (!visible.length) return "loading";
  return visible.every(page => {
    if (!page.querySelector('[data-stroke-layer-page]') || !page.querySelector('[data-testid="pin-overlay"]')) return false;
    if (page.hasAttribute("data-pdf-page-ready")) {
      return page.dataset.pdfPageReady === "true" && Boolean(page.querySelector('.pdfjsTextLayer[data-ready="true"]'));
    }
    return Array.from(page.querySelectorAll("img")).some(image => image.complete && image.naturalWidth > 0);
  }) ? "ready" : "loading";
}

export function useViewerOpeningReady({ viewportRef, initialFitDoneRef, isActive, isEmpty }: {
  viewportRef: RefObject<HTMLDivElement | null>;
  initialFitDoneRef: RefObject<boolean>;
  isActive: boolean;
  isEmpty: boolean;
}) {
  const [ready, setReady] = useState(isEmpty);
  useLayoutEffect(() => {
    if (ready || !isActive) return;
    let frame = 0;
    let previous = "";
    const check = () => {
      const viewport = viewportRef.current;
      if (viewport) {
        const state = readViewerOpeningState(viewport);
        // The real page, page-order layout and fitted transform must agree
        // across frames before the loading cover can expose any pixels.
        const geometry = Array.from(viewport.querySelectorAll<HTMLElement>("[data-page-key]")).map(page => {
          const box = page.getBoundingClientRect();
          return [page.dataset.pageKey, box.x, box.y, box.width, box.height].join(":");
        }).join("|");
        if (state === "error" || (state === "ready" && geometry === previous)) {
          // Selection opens another toolbar during a drag. Its DOM changes
          // must not restart the opening fit under the pointer.
          initialFitDoneRef.current = true;
          setReady(true);
          return;
        }
        previous = state === "ready" ? geometry : "";
      }
      frame = requestAnimationFrame(check);
    };
    frame = requestAnimationFrame(check);
    return () => cancelAnimationFrame(frame);
  }, [isActive, ready, viewportRef, initialFitDoneRef]);
  return ready;
}
