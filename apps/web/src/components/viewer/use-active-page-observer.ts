import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import type { FloorRecord } from "@/lib/walkthroughs";
import type { ViewerSessionRestoration } from "./use-viewer-transform-session";

export type VisiblePageCandidate = {
  key: string;
  ratio: number;
  top: number;
};

export function chooseActivePageKey(
  candidates: Iterable<VisiblePageCandidate>,
): string | null {
  let bestKey: string | null = null;
  let bestRatio = 0;
  let bestTop = Infinity;
  for (const candidate of candidates) {
    if (
      candidate.ratio > bestRatio ||
      (candidate.ratio === bestRatio && candidate.top < bestTop)
    ) {
      bestKey = candidate.key;
      bestRatio = candidate.ratio;
      bestTop = candidate.top;
    }
  }
  return bestKey;
}

export function useActivePageObserver({
  initialActivePageKey,
  isEmpty,
  pdfPageCounts,
  floors,
  viewportRef,
  zoomLayerRef,
  restoration,
}: {
  initialActivePageKey: string | null;
  isEmpty: boolean;
  pdfPageCounts: Record<string, number>;
  floors: FloorRecord[];
  viewportRef: RefObject<HTMLElement | null>;
  zoomLayerRef: RefObject<HTMLElement | null>;
  restoration?: ViewerSessionRestoration;
}) {
  const [activePageKey, setActivePageKey] = useState<string | null>(
    () => initialActivePageKey,
  );
  const restoredScopeRef = useRef<string | null>(null);
  const restoreScope = restoration?.scope;
  const restoreReady = restoration?.ready;
  const restoredPage = restoration?.snapshot?.activePageKey;
  useLayoutEffect(() => {
    if (
      !restoreReady ||
      restoreScope === undefined ||
      restoredScopeRef.current === restoreScope
    ) return;
    restoredScopeRef.current = restoreScope;
    setActivePageKey(restoredPage ?? null);
  }, [restoreReady, restoreScope, restoredPage]);

  useEffect(() => {
    const viewport = viewportRef.current;
    const layer = zoomLayerRef.current;
    if (
      !viewport ||
      !layer ||
      isEmpty ||
      (restoreScope !== undefined && !restoreReady)
    ) return;

    let disposed = false;
    const visible = new Map<string, { ratio: number; top: number }>();
    const chooseActive = () => {
      const bestKey = chooseActivePageKey(
        [...visible.entries()].map(([key, value]) => ({ key, ...value })),
      );
      if (bestKey) setActivePageKey(bestKey);
    };

    const observer = new IntersectionObserver(
      (observed) => {
        if (disposed) return;
        for (const entry of observed) {
          const key = entry.target.getAttribute("data-page-key");
          if (!key) continue;
          if (entry.isIntersecting) {
            visible.set(key, {
              ratio: entry.intersectionRatio,
              top: entry.boundingClientRect.top,
            });
          } else {
            visible.delete(key);
          }
        }
        chooseActive();
      },
      {
        root: viewport,
        threshold: [0, 0.1, 0.25, 0.5, 0.75, 1],
      },
    );

    const nodes = layer.querySelectorAll<HTMLElement>("[data-page-key]");
    nodes.forEach((node) => observer.observe(node));
    return () => {
      disposed = true;
      observer.disconnect();
    };
  }, [
    floors,
    isEmpty,
    pdfPageCounts,
    viewportRef,
    zoomLayerRef,
    restoreReady,
    restoreScope,
  ]);

  return { activePageKey, setActivePageKey };
}
