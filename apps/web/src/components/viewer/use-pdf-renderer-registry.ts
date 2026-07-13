import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  type RefObject,
} from "react";
import {
  WALKTHROUGH_VIEWER_INTERACTION_EVENT,
  addWalkthroughSignalListener,
} from "@/lib/walkthrough-events";
import type {
  PdfRendererDocumentIdentity,
  PdfRendererHandle,
  PdfRendererRegistrationEvent,
} from "./pdf-renderer";
import type { PdfPageGeometryPreparationResult } from "./use-pdf-page-geometry";
import {
  MAX_SCALE,
  RASTERIZE_SETTLE_MS,
  rasterTargetForDisplayScale,
  type ViewerTransform,
} from "./viewer-transform";

type PdfRendererEntry = {
  identity: PdfRendererDocumentIdentity;
  handle: PdfRendererHandle;
  generation: number;
};

export type PdfRendererSnapshot = PdfRendererDocumentIdentity & {
  floorId: string;
  handle: PdfRendererHandle;
  generation: number;
};

function sameDocumentIdentity(
  left: PdfRendererDocumentIdentity,
  right: PdfRendererDocumentIdentity,
) {
  return (
    left.assetId === right.assetId && left.documentKey === right.documentKey
  );
}

function stalePreparationResult(
  result: PdfPageGeometryPreparationResult,
): PdfPageGeometryPreparationResult {
  return { ...result, current: false, exact: false };
}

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
  const handlesRef = useRef<Map<string, PdfRendererEntry>>(new Map());
  const nextGenerationRef = useRef(1);
  const fallbackScaleRef = useRef(transformScale);
  const isActiveRef = useRef(isActive);
  useLayoutEffect(() => {
    fallbackScaleRef.current = transformScale;
    isActiveRef.current = isActive;
  }, [isActive, transformScale]);

  const targetForCurrentTransform = useCallback(
    () => rasterTargetForTransform(transformRef, fallbackScaleRef.current),
    [transformRef],
  );

  const handleRendererReady = useCallback(
    (floorId: string, event: PdfRendererRegistrationEvent) => {
      const handles = handlesRef.current;
      if (event.status === "removed") {
        const current = handles.get(floorId);
        if (
          current?.handle === event.handle &&
          sameDocumentIdentity(current.identity, event.identity)
        ) {
          handles.delete(floorId);
        }
        return;
      }

      handles.set(floorId, {
        identity: event.identity,
        handle: event.handle,
        generation: nextGenerationRef.current++,
      });
      if (isActiveRef.current) {
        event.handle.commitSettle(targetForCurrentTransform());
      }
    },
    [targetForCurrentTransform],
  );

  const capturePdfRenderer = useCallback(
    (floorId: string, identity: PdfRendererDocumentIdentity) => {
      const entry = handlesRef.current.get(floorId);
      if (!entry || !sameDocumentIdentity(entry.identity, identity)) {
        return null;
      }
      return {
        floorId,
        ...entry.identity,
        handle: entry.handle,
        generation: entry.generation,
      } satisfies PdfRendererSnapshot;
    },
    [],
  );

  const isPdfRendererSnapshotCurrent = useCallback(
    (snapshot: PdfRendererSnapshot) => {
      const current = handlesRef.current.get(snapshot.floorId);
      return Boolean(
        current &&
          current.handle === snapshot.handle &&
          current.generation === snapshot.generation &&
          sameDocumentIdentity(current.identity, snapshot),
      );
    },
    [],
  );

  const arePdfRendererSnapshotsCurrent = useCallback(
    (snapshots: PdfRendererSnapshot[]) =>
      snapshots.every(isPdfRendererSnapshotCurrent),
    [isPdfRendererSnapshotCurrent],
  );

  const preparePdfPage = useCallback(
    async (snapshot: PdfRendererSnapshot, pageIndex: number) => {
      if (!isPdfRendererSnapshotCurrent(snapshot)) return null;
      const result = await snapshot.handle.preparePage(
        pageIndex,
        targetForCurrentTransform(),
      );
      return isPdfRendererSnapshotCurrent(snapshot)
        ? result
        : stalePreparationResult(result);
    },
    [isPdfRendererSnapshotCurrent, targetForCurrentTransform],
  );

  const preparePdfFloor = useCallback(
    async (snapshot: PdfRendererSnapshot) => {
      if (!isPdfRendererSnapshotCurrent(snapshot)) return null;
      const result = await snapshot.handle.prepareDocumentGeometry();
      return isPdfRendererSnapshotCurrent(snapshot)
        ? result
        : stalePreparationResult(result);
    },
    [isPdfRendererSnapshotCurrent],
  );

  // The live CSS transform updates immediately while React/session state waits
  // for interaction idle. Settle raster fidelity from the live ref shortly
  // after the last input so zoom does not remain blurry for that full delay.
  useEffect(() => {
    if (!isActive) return;
    let timer: number | null = null;
    const removeInteractionListener = addWalkthroughSignalListener(
      WALKTHROUGH_VIEWER_INTERACTION_EVENT,
      () => {
        if (timer !== null) window.clearTimeout(timer);
        timer = window.setTimeout(() => {
          timer = null;
          const target = targetForCurrentTransform();
          for (const entry of handlesRef.current.values()) {
            entry.handle.commitSettle(target);
          }
        }, RASTERIZE_SETTLE_MS);
      },
    );
    return () => {
      removeInteractionListener();
      if (timer !== null) window.clearTimeout(timer);
    };
  }, [isActive, targetForCurrentTransform]);

  // Delayed React state remains a safety net for navigation-driven scale
  // changes. commitSettle only raises the retained raster target.
  useEffect(() => {
    if (!isActive) return;
    const target = Math.min(
      rasterTargetForDisplayScale(transformScale),
      MAX_SCALE,
    );
    const timer = window.setTimeout(() => {
      for (const entry of handlesRef.current.values()) {
        entry.handle.commitSettle(target);
      }
    }, RASTERIZE_SETTLE_MS);
    return () => window.clearTimeout(timer);
  }, [isActive, transformScale]);

  return {
    handleRendererReady,
    capturePdfRenderer,
    arePdfRendererSnapshotsCurrent,
    preparePdfFloor,
    preparePdfPage,
  };
}
