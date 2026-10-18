import { useEffect, useState, type RefObject } from "react";
import type { FloorRecord } from "@/lib/walkthroughs";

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
  pageOrder,
}: {
  initialActivePageKey: string | null;
  isEmpty: boolean;
  pdfPageCounts: Record<string, number>;
  floors: FloorRecord[];
  viewportRef: RefObject<HTMLElement | null>;
  zoomLayerRef: RefObject<HTMLElement | null>;
  pageOrder?:readonly unknown[];
}) {
  const [activePageKey, setActivePageKey] = useState<string | null>(
    () => initialActivePageKey,
  );

  useEffect(() => {
    const viewport = viewportRef.current;
    const layer = zoomLayerRef.current;
    if (!viewport || !layer || isEmpty) return;

    const visible = new Map<string, { ratio: number; top: number }>();
    const chooseActive = () => {
      const bestKey = chooseActivePageKey(
        [...visible.entries()].map(([key, value]) => ({ key, ...value })),
      );
      if (bestKey) setActivePageKey(bestKey);
    };

    const observer = new IntersectionObserver(
      (observed) => {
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
    return () => observer.disconnect();
  }, [floors, isEmpty, pdfPageCounts, viewportRef, zoomLayerRef,pageOrder]);

  return { activePageKey, setActivePageKey };
}
