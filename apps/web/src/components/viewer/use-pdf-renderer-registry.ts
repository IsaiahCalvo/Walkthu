import { useCallback, useEffect, useRef, type RefObject } from "react";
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
