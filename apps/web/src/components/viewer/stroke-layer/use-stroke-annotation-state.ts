"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  addWalkthroughEventListener,
  dispatchWalkthroughEvent,
} from "@/lib/walkthrough-events";
import type { AnnotationRecord } from "@/lib/walkthroughs";
import {usePageOrderDisplay} from "../page-order-display";
import { useViewerActiveState } from "../viewer-active-state";
import {
  annotationIdsForAvailableEvent,
  mergeEffectiveAnnotations,
  mergeFetchedAnnotationsByPage,
  pageAnnotationsApiUrl,
  type OptimisticAnnotationPatch,
} from "./stroke-layer-model";

export function useStrokeAnnotationState(
  annotationsByPage: Record<string, AnnotationRecord[]>,
  options: {
    walkthroughId?: string;
    lazyLoad?: boolean;
  } = {},
) {
  const { walkthroughId, lazyLoad = false } = options;
  const activeViewer = useViewerActiveState();
  const visiblePages = usePageOrderDisplay();
  const ownsActiveViewer =
    activeViewer.isActive && activeViewer.walkthroughId === walkthroughId;
  const [loadedAnnotationsByPage, setLoadedAnnotationsByPage] =
    useState(annotationsByPage);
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

  // Optimistic state stays local to this mounted walkthrough and clears on a
  // full reload, when the authoritative annotation payload is read again.
  const [optimisticAdded, setOptimisticAdded] = useState<
    ReadonlyMap<string, AnnotationRecord>
  >(new Map());
  const [optimisticDeleted, setOptimisticDeleted] = useState<
    ReadonlySet<string>
  >(new Set());
  const [optimisticUpdated, setOptimisticUpdated] = useState<
    ReadonlyMap<string, OptimisticAnnotationPatch>
  >(new Map());
  const [selectedAnnotationIds, setSelectedAnnotationIds] = useState<
    ReadonlySet<string>
  >(new Set());

  const addOptimisticAnnotation = useCallback(
    (annotation: AnnotationRecord) => {
      setOptimisticAdded((prev) => {
        const next = new Map(prev);
        next.set(annotation.id, annotation);
        return next;
      });
    },
    [],
  );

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

  const setAnnotationPatch = useCallback(
    (annotationId: string, patch: OptimisticAnnotationPatch) => {
      setOptimisticUpdated((previous) => {
        const next = new Map(previous);
        next.set(annotationId, patch);
        return next;
      });
    },
    [],
  );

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

  const selectAnnotation = useCallback(
    (annotationId: string) => {
      setSelectedAnnotationIds(new Set([annotationId]));
      if (walkthroughId && ownsActiveViewer) {
        if(!selectedAnnotationIds.has(annotationId)){
          dispatchWalkthroughEvent("walkthrough.pdfAnnotations.selection.changed",{walkthroughId,annotationIds:[]});
        }
        dispatchWalkthroughEvent("walkthrough.annotations.selection.changed", {
          walkthroughId,
          annotationIds: [annotationId],
        });
      }
      console.log("[draw:canvas:annotation-selected]", { annotationId });
    },
    [ownsActiveViewer, walkthroughId, selectedAnnotationIds],
  );

  const clearSelection = useCallback(() => {
    setSelectedAnnotationIds(new Set());
    if (walkthroughId && ownsActiveViewer) {
      dispatchWalkthroughEvent("walkthrough.annotations.selection.changed", {
        walkthroughId,
        annotationIds: [],
      });
    }
  }, [ownsActiveViewer, walkthroughId]);

  useEffect(() => {
    if (!walkthroughId || !ownsActiveViewer) return;
    const removeSelection = addWalkthroughEventListener(
      "walkthrough.annotations.selection.changed",
      (e) => {
        const detail = e.detail;
        if (!detail || detail.walkthroughId !== walkthroughId) return;
        setSelectedAnnotationIds(new Set(detail.annotationIds ?? []));
      },
    );
    const removeConfirmed=addWalkthroughEventListener("walkthrough.selection.mutation.confirmed",({detail})=>{
      if(detail.walkthroughId!==walkthroughId)return;
      for(const annotation of detail.annotations){addOptimisticAnnotation(annotation);setAnnotationPatch(annotation.id,{stroke:annotation.stroke,revision:annotation.revision,updated_at:annotation.updated_at});restoreAnnotationDeleted(annotation.id);}
      detail.deletedIds.forEach(markAnnotationDeleted);
    });
    const removeDeleted = addWalkthroughEventListener(
      "walkthrough.annotations.deleted",
      (e) => {
        const detail = e.detail;
        if (!detail || detail.walkthroughId !== walkthroughId) return;
        const annotationIds = detail.annotationIds ?? [];
        if (annotationIds.length === 0) return;
        markAnnotationsDeletedFromEvent(annotationIds);
      },
    );
    return () => {
      removeSelection();
      removeDeleted();
      removeConfirmed();
    };
  }, [markAnnotationsDeletedFromEvent, ownsActiveViewer, walkthroughId,addOptimisticAnnotation,setAnnotationPatch,restoreAnnotationDeleted,markAnnotationDeleted]);

  const effectiveByPage = useMemo(
    () =>
      mergeEffectiveAnnotations(
        loadedAnnotationsByPage,
        optimisticAdded,
        optimisticDeleted,
        optimisticUpdated,
      ),
    [
      loadedAnnotationsByPage,
      optimisticAdded,
      optimisticDeleted,
      optimisticUpdated,
    ],
  );

  useEffect(() => {
    if (!walkthroughId || !ownsActiveViewer) return;
    dispatchWalkthroughEvent("walkthrough.annotations.available.changed", {
      walkthroughId,
      annotationIds: annotationIdsForAvailableEvent(visiblePages ? Object.fromEntries(Object.entries(effectiveByPage).filter(([key])=>visiblePages.has(key))) : effectiveByPage),
    });
  }, [effectiveByPage, visiblePages, ownsActiveViewer, walkthroughId]);

  return {
    effectiveByPage,
    selectedAnnotationIds,
    addOptimisticAnnotation,
    replaceOptimisticAnnotation,
    removeOptimisticAnnotation,
    markAnnotationDeleted,
    restoreAnnotationDeleted,
    setAnnotationPatch,
    selectAnnotation,
    clearSelection,
    loadPageAnnotations,
  };
}
