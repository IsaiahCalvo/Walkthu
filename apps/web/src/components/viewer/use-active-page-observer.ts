import { useEffect, useState, type RefObject } from "react";
import type { FloorRecord } from "@/lib/walkthroughs";

export type VisiblePageCandidate = {
  key: string;
  ratio: number;
  top: number;
};

/**
 * The most visible page, the top one on a tie. When `current` ties for most
 * visible it stays: with small pages several show whole, and the counter
 * must not jump to a neighbour (Grid, Double and Across put pages side by
 * side with the same top).
 */
const TIE_RATIO = 0.01;

export function chooseActivePageKey(
  candidates: Iterable<VisiblePageCandidate>,
  current: string | null = null,
): string | null {
  let bestKey: string | null = null;
  let bestRatio = 0;
  let bestTop = Infinity;
  let currentRatio = -1;
  for (const candidate of candidates) {
    if (candidate.key === current) currentRatio = candidate.ratio;
    if (
      candidate.ratio > bestRatio ||
      (candidate.ratio === bestRatio && candidate.top < bestTop)
    ) {
      bestKey = candidate.key;
      bestRatio = candidate.ratio;
      bestTop = candidate.top;
    }
  }
  // Within a hair: a page edge on a half pixel reads 0.998, not 1.
  if (current !== null && bestRatio > 0 && currentRatio >= bestRatio - TIE_RATIO) return current;
  return bestKey;
}

export function useActivePageObserver({
  initialActivePageKey,
  paged = false,
  isEmpty,
  pdfPageCounts,
  floors,
  viewportRef,
  zoomLayerRef,
}: {
  initialActivePageKey: string | null;
  paged?: boolean;
  isEmpty: boolean;
  pdfPageCounts: Record<string, number>;
  floors: FloorRecord[];
  viewportRef: RefObject<HTMLElement | null>;
  zoomLayerRef: RefObject<HTMLElement | null>;
}) {
  const [activePageKey, setActivePageKey] = useState<string | null>(
    () => initialActivePageKey,
  );

  useEffect(() => {
    const viewport = viewportRef.current;
    const layer = zoomLayerRef.current;
    if (!viewport || !layer || isEmpty || paged) return;

    const visible = new Map<string, { ratio: number; top: number }>();
    const chooseActive = () => {
      const candidates = [...visible.entries()].map(([key, value]) => ({ key, ...value }));
      setActivePageKey((current) => chooseActivePageKey(candidates, current) ?? current);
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
  }, [floors, isEmpty, paged, pdfPageCounts, viewportRef, zoomLayerRef]);

  return { activePageKey, setActivePageKey };
}
