import { useCallback, useEffect, useRef, type RefObject } from "react";
import {
  WALKTHROUGH_VIEWER_INTERACTION_EVENT,
  addWalkthroughSignalListener,
} from "@/lib/walkthrough-events";
import type { PdfRendererHandle } from "./pdf-renderer";
import {
  MAX_SCALE,
  RASTERIZE_SETTLE_MS,
  rasterTargetForDisplayScale,
  type ViewerTransform,
} from "./viewer-transform";

function rasterTargetForTransform(
  transformRef: RefObject<ViewerTransform | null>,
  fallbackScale: number,
) {
  const scale = transformRef.current?.scale ?? fallbackScale;
  return Math.min(rasterTargetForDisplayScale(scale), MAX_SCALE);
}

export function usePdfRendererRegistry({
  isActive,
  transformScale,
  transformRef,
}: {
  isActive: boolean;
  transformScale: number;
  transformRef: RefObject<ViewerTransform | null>;
}) {
  const handlesRef = useRef<Map<string, PdfRendererHandle>>(new Map());
  const transformScaleRef = useRef(transformScale);
  useEffect(() => {
    transformScaleRef.current = transformScale;
  }, [transformScale]);

  const targetForCurrentTransform = useCallback(
    () => rasterTargetForTransform(transformRef, transformScale),
    [transformRef, transformScale],
  );

  const handleRendererReady = useCallback(
    (floorId: string, handle: PdfRendererHandle | null) => {
      const handles = handlesRef.current;
      if (handle) {
        handles.set(floorId, handle);
        handle.commitSettle(targetForCurrentTransform());
      } else {
        handles.delete(floorId);
      }
    },
    [targetForCurrentTransform],
  );

  const preparePdfPage = useCallback(
    (floorId: string, pageIndex: number) => {
      handlesRef.current
        .get(floorId)
        ?.preparePage(pageIndex, targetForCurrentTransform());
    },
    [targetForCurrentTransform],
  );

  // Fast settle: re-raster RASTERIZE_SETTLE_MS after the LAST zoom/pan input,
  // reading the live transform ref directly. React transform state deliberately
  // syncs much later (session persistence and page navigation depend on that
  // delay), so waiting on `transformScale` would add most of a second of blur
  // after every gesture.
  useEffect(() => {
    if (!isActive) return;
    let timer: number | null = null;
    const removeInteractionListener = addWalkthroughSignalListener(
      WALKTHROUGH_VIEWER_INTERACTION_EVENT,
      () => {
        if (timer !== null) window.clearTimeout(timer);
        timer = window.setTimeout(() => {
          timer = null;
          const target = rasterTargetForTransform(
            transformRef,
            transformScaleRef.current,
          );
          for (const handle of handlesRef.current.values()) {
            handle.commitSettle(target);
          }
        }, RASTERIZE_SETTLE_MS);
      },
    );
    return () => {
      removeInteractionListener();
      if (timer !== null) window.clearTimeout(timer);
    };
  }, [isActive, transformRef]);

  // Late safety net: when the delayed React transform sync lands (or the scale
  // arrives through navigation), settle again at that scale. Idempotent with
  // the fast interaction settle above because commitSettle only raises fidelity.
  useEffect(() => {
    if (!isActive) return;
    const target = Math.min(
      rasterTargetForDisplayScale(transformScale),
      MAX_SCALE,
    );
    const timer = window.setTimeout(() => {
      for (const handle of handlesRef.current.values()) {
        handle.commitSettle(target);
      }
    }, RASTERIZE_SETTLE_MS);
    return () => window.clearTimeout(timer);
  }, [isActive, transformScale]);

  return { handleRendererReady, preparePdfPage };
}
