"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  addWalkthroughEventListener,
  dispatchWalkthroughEvent,
} from "@/lib/walkthrough-events";
import type { AnnotationRecord } from "@/lib/walkthroughs";
import {
  annotationIdsForAvailableEvent,
  mergeEffectiveAnnotations,
  mergeFetchedAnnotationsByPage,
  pageAnnotationsApiUrl,
} from "./stroke-layer-model";

const fetchedPageAnnotations = new Map<string, AnnotationRecord[]>();
const pageAnnotationRequests = new Map<string, Promise<void>>();

export function clearStrokeAnnotationPageCache() {
  fetchedPageAnnotations.clear();
  pageAnnotationRequests.clear();
}

function annotationCacheKey(walkthroughId: string, pageKey: string) {
  return `${walkthroughId}:${pageKey}`;
}

function mergeCachedAnnotations(
  annotationsByPage: Record<string, AnnotationRecord[]>,
  walkthroughId: string | undefined,
) {
  if (!walkthroughId) return annotationsByPage;
  const prefix = `${walkthroughId}:`;
  let next: Record<string, AnnotationRecord[]> | null = null;
  for (const [key, annotations] of fetchedPageAnnotations) {
    if (!key.startsWith(prefix)) continue;
    next ??= { ...annotationsByPage };
    next[key.slice(prefix.length)] = annotations;
  }
  return next ?? annotationsByPage;
}

export function useStrokeAnnotationState(
  annotationsByPage: Record<string, AnnotationRecord[]>,
  options: {
    walkthroughId?: string;
    lazyLoad?: boolean;
  } = {},
) {
  const { walkthroughId, lazyLoad = false } = options;
  const [loadedAnnotationsByPage, setLoadedAnnotationsByPage] = useState(
    () => mergeCachedAnnotations(annotationsByPage, walkthroughId),
  );
  const previousWalkthroughIdRef = useRef(walkthroughId);

  useEffect(() => {
    if (previousWalkthroughIdRef.current === walkthroughId) return;
    previousWalkthroughIdRef.current = walkthroughId;
    setLoadedAnnotationsByPage(
      mergeCachedAnnotations(annotationsByPage, walkthroughId),
    );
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
      const cacheKey = annotationCacheKey(walkthroughId, pageKey);
      const cachedAnnotations = fetchedPageAnnotations.get(cacheKey);
      if (cachedAnnotations) {
        setLoadedAnnotationsByPage((prev) =>
          mergeFetchedAnnotationsByPage(prev, pageKey, cachedAnnotations),
        );
        return;
      }
      if (pageAnnotationRequests.has(cacheKey)) return;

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
          fetchedPageAnnotations.set(cacheKey, annotations);
          setLoadedAnnotationsByPage((prev) =>
            mergeFetchedAnnotationsByPage(prev, pageKey, annotations),
          );
          console.log("[draw:canvas:annotations-loaded]", {
            pageKey,
            count: annotations.length,
          });
        })
        .catch((error: unknown) => {
          pageAnnotationRequests.delete(cacheKey);
          console.warn("[draw:canvas:annotations-load-failed]", {
            pageKey,
            reason: error instanceof Error ? error.message : String(error),
          });
        });

      pageAnnotationRequests.set(cacheKey, request);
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
      mergeEffectiveAnnotations(
        loadedAnnotationsByPage,
        optimisticAdded,
        optimisticDeleted,
      ),
    [loadedAnnotationsByPage, optimisticAdded, optimisticDeleted],
  );

  useEffect(() => {
    dispatchWalkthroughEvent("walkthrough.annotations.available.changed", {
      annotationIds: annotationIdsForAvailableEvent(effectiveByPage),
    });
  }, [effectiveByPage]);

  return {
    effectiveByPage,
    selectedAnnotationIds,
    addOptimisticAnnotation,
    replaceOptimisticAnnotation,
    removeOptimisticAnnotation,
    markAnnotationDeleted,
    restoreAnnotationDeleted,
    selectAnnotation,
    clearSelection,
    loadPageAnnotations,
  };
}
