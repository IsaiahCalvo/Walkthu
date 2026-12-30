"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createHistoryPageOverlay } from "@/vendor/survey-viewer/src/components/revisions/historyPageOverlay.js";
import { PortalToPageWrapper } from "../pin-layer/page-wrapper-portal";

/** What a line of History is about: a page, and the marks or Nodes on it. */
export type HistorySpot = { floorId: string; pageIndex: number; markIds: string[] };

type Overlay = {
  setHighlight: (spec: { pageNumber: number; markIds: string[]; lifetimeMs?: number }) => unknown;
  setHover: (spec: { pageNumber: number; markIds: string[] } | null) => void;
  clearHighlight: () => void;
  hasHighlight: () => boolean;
  destroy: () => void;
};

const keyOf = (spot: Pick<HistorySpot, "floorId" | "pageIndex">) => `${spot.floorId}:${spot.pageIndex}`;

/**
 * The soft blue wash and thin outline History puts round what a line is about,
 * drawn by Survey's own file (historyPageOverlay.js). It finds a page by the
 * box of its mark layer, so a page in use gets an empty one of its own size.
 */
export function useHistoryHighlight(active: boolean) {
  const overlayRef = useRef<Overlay | null>(null);
  const numbers = useRef(new Map<string, number>());
  const [picked, setPicked] = useState<HistorySpot | null>(null);
  const [pointed, setPointed] = useState<HistorySpot | null>(null);

  // Drawn once the page's box stands: any sooner and its fade in would be over
  // before there is anything to see.
  const waiting = useRef(new Map<string, () => void>());
  const drawOn = useCallback((spot: HistorySpot, draw: (place: { pageNumber: number; markIds: string[] }) => void) => {
    const key = keyOf(spot);
    const pageNumber = numbers.current.get(key) ?? numbers.current.size + 1;
    numbers.current.set(key, pageNumber);
    const go = () => draw({ pageNumber, markIds: spot.markIds });
    if (document.querySelector(`[data-svg-annotation-layer="${pageNumber}"]`)) go();
    else waiting.current.set(key, go);
  }, []);
  const boxStands = useCallback((box: SVGSVGElement | null) => {
    const key = box?.dataset.historyPage;
    if (!key) return;
    waiting.current.get(key)?.();
    waiting.current.delete(key);
  }, []);

  useEffect(() => {
    if (!active) return;
    const overlay = createHistoryPageOverlay() as Overlay;
    const wait = waiting.current;
    overlayRef.current = overlay;
    return () => {
      overlayRef.current = null;
      wait.clear();
      overlay.destroy();
      setPicked(null);
      setPointed(null);
    };
  }, [active]);

  const highlight = useCallback(
    (spot: HistorySpot | null, lifetimeMs?: number) => {
      setPicked(spot);
      if (spot) drawOn(spot, (place) => overlayRef.current?.setHighlight({ ...place, lifetimeMs }));
      else overlayRef.current?.clearHighlight();
    },
    [drawOn],
  );
  const hover = useCallback(
    (spot: HistorySpot | null) => {
      setPointed(spot);
      if (spot) drawOn(spot, (place) => overlayRef.current?.setHover(place));
      else overlayRef.current?.setHover(null);
    },
    [drawOn],
  );

  const pages = useMemo(() => {
    const byKey = new Map<string, HistorySpot>();
    for (const spot of [picked, pointed]) if (spot) byKey.set(keyOf(spot), spot);
    return [...byKey];
  }, [picked, pointed]);
  const anchors = pages.map(([key, spot]) => (
    <PortalToPageWrapper key={key} floorId={spot.floorId} pageIndex={spot.pageIndex}>
      <svg
        ref={boxStands}
        aria-hidden="true"
        data-history-page={key}
        data-svg-annotation-layer={numbers.current.get(key)}
        viewBox="0 0 1000 1000"
        preserveAspectRatio="none"
        className="pointer-events-none absolute inset-0 size-full"
      />
    </PortalToPageWrapper>
  ));
  return { highlight, hover, anchors };
}
