"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { AnnotationStroke } from "@/app/actions/annotation-actions";
import {
  addWalkthroughEventListener,
  dispatchWalkthroughEvent,
} from "@/lib/walkthrough-events";
import type { AnnotationRecord } from "@/lib/walkthroughs";
import { applyGeometryOverrides } from "../selection/stroke-selection-model";
import {
  annotationIdsForAvailableEvent,
  mergeEffectiveAnnotations,
  mergeFetchedAnnotationsByPage,
  pageAnnotationsApiUrl,
} from "./stroke-layer-model";

export function useStrokeAnnotationState(
  annotationsByPage: Record<string, AnnotationRecord[]>,
  options: {
    walkthroughId?: string;
    lazyLoad?: boolean;
  } = {},
) {
  const { walkthroughId, lazyLoad = false } = options;
  const [loadedAnnotationsByPage, setLoadedAnnotationsByPage] = useState(
    annotationsByPage,
  );
  const pageRequestCacheRef = useRef<ReadonlyMap<string, Promise<void>>>(
    new Map(),
  );
  const previousWalkthroughIdRef = useRef(walkthroughId);

  useEffect(() => {
    if (previousWalkthroughIdRef.current === walkthroughId) return;
    previousWalkthroughIdRef.current = walkthroughId;
    pageRequestCacheRef.current = new Map();
    setLoadedAnnotationsByPage(annotationsByPage);
  }, [annotationsByPage, walkthroughId]);

  // Optimistic state: locally-added annotations (by id) and locally-deleted
  // ids. Both clear on full reload (matches Phase 03.5 chassis).
  const [optimisticAdded, setOptimisticAdded] = useState<
    ReadonlyMap<string, AnnotationRecord>
  >(new Map());
  const [optimisticDeleted, setOptimisticDeleted] = useState<
    ReadonlySet<string>
  >(new Set());
  const [selectedAnnotationIds, setSelectedAnnotationIds] = useState<
    ReadonlySet<string>
  >(new Set());
  // Optimistic geometry rewrites from selection transforms (move/resize/
  // rotate). Kept separate from optimisticAdded because an id already present
  // in the server-fetched list can't be overridden through the add map.
  const [geometryOverrides, setGeometryOverrides] = useState<
    ReadonlyMap<string, AnnotationStroke>
  >(new Map());

  const addOptimisticAnnotation = useCallback((annotation: AnnotationRecord) => {
    setOptimisticAdded((prev) => {
      const next = new Map(prev);
      next.set(annotation.id, annotation);
      return next;
    });
  }, []);

  const replaceOptimisticAnnotation = useCallback(
    (tempId: string, annotation: AnnotationRecord) => {
      setOptimisticAdded((prev) => {
        const next = new Map(prev);
        next.delete(tempId);
        next.set(annotation.id, annotation);
        return next;
      });
    },
    [],
  );

  const loadPageAnnotations = useCallback(
    ({
      floorId,
      pageIndex,
      pageKey,
    }: {
      floorId: string;
      pageIndex: number;
      pageKey: string;
    }) => {
      if (!lazyLoad || !walkthroughId) return;
      if (pageRequestCacheRef.current.has(pageKey)) return;

      const request = fetch(
        pageAnnotationsApiUrl({ walkthroughId, floorId, pageIndex }),
        {
          credentials: "same-origin",
          headers: { Accept: "application/json" },
        },
      )
        .then(async (response) => {
          if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
          }
          const payload = (await response.json()) as {
            annotations?: AnnotationRecord[];
          };
          const annotations = Array.isArray(payload.annotations)
            ? payload.annotations
            : [];
          setLoadedAnnotationsByPage((prev) =>
            mergeFetchedAnnotationsByPage(prev, pageKey, annotations),
          );
          console.log("[draw:canvas:annotations-loaded]", {
            pageKey,
            count: annotations.length,
          });
        })
        .catch((error: unknown) => {
          pageRequestCacheRef.current = new Map(
            Array.from(pageRequestCacheRef.current).filter(
              ([key]) => key !== pageKey,
            ),
          );
          console.warn("[draw:canvas:annotations-load-failed]", {
            pageKey,
            reason: error instanceof Error ? error.message : String(error),
          });
        });

      pageRequestCacheRef.current = new Map(pageRequestCacheRef.current).set(
        pageKey,
        request,
      );
    },
    [lazyLoad, walkthroughId],
  );

  const removeOptimisticAnnotation = useCallback((annotationId: string) => {
    setOptimisticAdded((prev) => {
      const next = new Map(prev);
      next.delete(annotationId);
      return next;
    });
  }, []);

  const markAnnotationDeleted = useCallback((annotationId: string) => {
    setOptimisticDeleted((prev) => {
      const next = new Set(prev);
      next.add(annotationId);
      return next;
    });
  }, []);

  const restoreAnnotationDeleted = useCallback((annotationId: string) => {
    setOptimisticDeleted((prev) => {
      const next = new Set(prev);
      next.delete(annotationId);
      return next;
    });
  }, []);

  const markAnnotationsDeletedFromEvent = useCallback(
    (annotationIds: string[]) => {
      setSelectedAnnotationIds((prev) => {
        const next = new Set(prev);
        for (const id of annotationIds) next.delete(id);
        return next;
      });
      setOptimisticDeleted((prev) => {
        const next = new Set(prev);
        for (const id of annotationIds) next.add(id);
        return next;
      });
    },
    [],
  );

  const selectAnnotation = useCallback((annotationId: string) => {
    setSelectedAnnotationIds(new Set([annotationId]));
    dispatchWalkthroughEvent("walkthrough.annotations.selection.changed", {
      annotationIds: [annotationId],
    });
    console.log("[draw:canvas:annotation-selected]", { annotationId });
  }, []);

  const replaceSelection = useCallback((annotationIds: string[]) => {
    setSelectedAnnotationIds(new Set(annotationIds));
    dispatchWalkthroughEvent("walkthrough.annotations.selection.changed", {
      annotationIds,
    });
  }, []);

  const setAnnotationGeometry = useCallback(
    (annotationId: string, stroke: AnnotationStroke) => {
      setGeometryOverrides((prev) => {
        const next = new Map(prev);
        next.set(annotationId, stroke);
        return next;
      });
    },
    [],
  );

  const clearAnnotationGeometry = useCallback((annotationId: string) => {
    setGeometryOverrides((prev) => {
      if (!prev.has(annotationId)) return prev;
      const next = new Map(prev);
      next.delete(annotationId);
      return next;
    });
  }, []);

  const clearSelection = useCallback(() => {
    setSelectedAnnotationIds(new Set());
    dispatchWalkthroughEvent("walkthrough.annotations.selection.changed", {
      annotationIds: [],
    });
  }, []);

  useEffect(() => {
    const removeSelection = addWalkthroughEventListener(
      "walkthrough.annotations.selection.changed",
      (e) => {
        const detail = e.detail;
        setSelectedAnnotationIds(new Set(detail?.annotationIds ?? []));
      },
    );
    const removeDeleted = addWalkthroughEventListener(
      "walkthrough.annotations.deleted",
      (e) => {
        const annotationIds = e.detail?.annotationIds ?? [];
        if (annotationIds.length === 0) return;
        markAnnotationsDeletedFromEvent(annotationIds);
      },
    );
    return () => {
      removeSelection();
      removeDeleted();
    };
  }, [markAnnotationsDeletedFromEvent]);

  const effectiveByPage = useMemo(
    () =>
      applyGeometryOverrides(
        mergeEffectiveAnnotations(
          loadedAnnotationsByPage,
          optimisticAdded,
          optimisticDeleted,
        ),
        geometryOverrides,
      ),
    [
      geometryOverrides,
      loadedAnnotationsByPage,
      optimisticAdded,
      optimisticDeleted,
    ],
  );

  useEffect(() => {
    dispatchWalkthroughEvent("walkthrough.annotations.available.changed", {
      annotationIds: annotationIdsForAvailableEvent(effectiveByPage),
    });
  }, [effectiveByPage]);

  return {
    effectiveByPage,
    selectedAnnotationIds,
    geometryOverrides,
    addOptimisticAnnotation,
    replaceOptimisticAnnotation,
    removeOptimisticAnnotation,
    markAnnotationDeleted,
    restoreAnnotationDeleted,
    selectAnnotation,
    replaceSelection,
    clearSelection,
    setAnnotationGeometry,
    clearAnnotationGeometry,
    loadPageAnnotations,
  };
}
