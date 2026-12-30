"use client";

import { strokeWithOpacity, type OpacityChannel } from "../suite-opacity";
import { pickIsOnAnotherPage } from "../selection/one-page-pick";
import { replaceMarkSelection } from "../selection/replace-mark-selection";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  addWalkthroughEventListener,
  dispatchWalkthroughEvent,
} from "@/lib/walkthrough-events";
import type { AnnotationRecord } from "@/lib/walkthroughs";
import { isWebFeatureOn } from "@/lib/release-channel";
import { failureWords } from "@/vendor/survey-home/failureWords.js";
import { dismissToast, showToast } from "@/vendor/survey-viewer/src/utils/toast";
import { expandGroupSelection } from "./mark-groups";
import type { LiveMark } from "./use-live-marks";
import { useViewerActiveState } from "../viewer-active-state";
import {
  annotationIdsForAvailableEvent,
  annotationPageKey,
  mergeEffectiveAnnotations,
  allAnnotationsApiUrl,
  mergeFetchedAnnotationsByPage,
  mergeLiveMarks,
  withUndoneMarks,
  pageAnnotationsApiUrl,
  type OptimisticAnnotationPatch,
  type UndoneMarks,
} from "./stroke-layer-model";

// A page's marks are asked for once, when the page draws, so a dropped answer
// would leave them missing until the walk is opened again.
const PAGE_LOAD_RETRY_DELAYS_MS = [1_000, 4_000];
const LOAD_FAILED_TOAST = "page-annotations-load-failed";

async function fetchPageAnnotations(url: string): Promise<AnnotationRecord[]> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      const response = await fetch(url, {
        credentials: "same-origin",
        headers: { Accept: "application/json" },
      });
      if (!response.ok) throw Object.assign(new Error(`HTTP ${response.status}`), { status: response.status });
      const payload = (await response.json()) as {
        annotations?: AnnotationRecord[];
      };
      return Array.isArray(payload.annotations) ? payload.annotations : [];
    } catch (error) {
      const delay = PAGE_LOAD_RETRY_DELAYS_MS[attempt];
      if (delay === undefined) throw error;
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
}

/** The same marks in new objects are no change: taking those would render for ever. */
function sameMarks(a: Record<string, AnnotationRecord[]>, b: Record<string, AnnotationRecord[]>) {
  const pages = Object.keys(a);
  return pages.length === Object.keys(b).length && pages.every((page) => a[page] === b[page] || (
    a[page]!.length === b[page]?.length && a[page]!.every((mark, index) => {
      const other = b[page]![index]!;
      return mark === other
        || (mark.id === other.id && mark.revision === other.revision && mark.updated_at === other.updated_at);
    })
  ));
}

export function useStrokeAnnotationState(
  annotationsByPage: Record<string, AnnotationRecord[]>,
  options: {
    walkthroughId?: string;
    lazyLoad?: boolean;
  } = {},
) {
  const { walkthroughId, lazyLoad = false } = options;
  const activeViewer = useViewerActiveState();
  const ownsActiveViewer =
    activeViewer.isActive && activeViewer.walkthroughId === walkthroughId;
  const [loadedAnnotationsByPage, setLoadedAnnotationsByPage] =
    useState(annotationsByPage);
  const pageRequestCacheRef = useRef<ReadonlyMap<string, Promise<void>>>(
    new Map(),
  );
  const previousWalkthroughIdRef = useRef(walkthroughId);
  const givenRef = useRef(annotationsByPage);

  useEffect(() => {
    // Read whole, the marks change only when the file is read again (a copied
    // page brings its marks). Loaded page by page, this starting set is stale.
    const unchanged = lazyLoad || sameMarks(givenRef.current, annotationsByPage);
    if (previousWalkthroughIdRef.current === walkthroughId && unchanged) return;
    previousWalkthroughIdRef.current = walkthroughId;
    givenRef.current = annotationsByPage;
    pageRequestCacheRef.current = new Map();
    setLoadedAnnotationsByPage(annotationsByPage);
  }, [annotationsByPage, lazyLoad, walkthroughId]);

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

  const [opacityPreview, setOpacityPreview] = useState<{
    channel: OpacityChannel;
    value: number;
    ids: ReadonlySet<string>;
  } | null>(null);
  useEffect(() => {
    if (!ownsActiveViewer) return;
    return addWalkthroughEventListener("walkthrough.stroke.opacity.preview", ({ detail }) => {
      if (detail.walkthroughId !== walkthroughId) return;
      const { channel, value } = detail;
      setOpacityPreview(value === null ? null : { channel, value, ids: selectedAnnotationIds });
    });
  }, [ownsActiveViewer, selectedAnnotationIds, walkthroughId]);

  // Picked marks as a drag in the colour picker shows them; not saved yet.
  const [stylePreview, setStylePreview] = useState<{
    strokes: ReadonlyMap<string, AnnotationRecord["stroke"]>;
    ids: ReadonlySet<string>;
  } | null>(null);
  const previewStrokes = useCallback(
    (strokes: ReadonlyMap<string, AnnotationRecord["stroke"]> | null) =>
      setStylePreview(strokes && { strokes, ids: selectedAnnotationIds }),
    [selectedAnnotationIds],
  );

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
    (tempId: string, annotation: AnnotationRecord, edited?: AnnotationRecord["stroke"]) => {
      setOptimisticAdded((prev) => {
        const next = new Map(prev);
        next.delete(tempId);
        next.set(annotation.id, annotation);
        return next;
      });
      if (edited) {
        setOptimisticUpdated((current) => new Map(current).set(annotation.id, {
          stroke: edited,
          revision: annotation.revision,
          updated_at: annotation.updated_at,
        }));
      }
      setSelectedAnnotationIds((current) => current.has(tempId)
        ? new Set(Array.from(current, (id) => id === tempId ? annotation.id : id))
        : current);
    },
    [],
  );

  // Pages whose marks did not come. A page with none and a page that failed
  // look the same, so the person is told, and can ask again.
  const mountedRef = useRef(true);
  const failedPagesRef = useRef(new Map<string, { floorId: string | null; pageIndex: number; pageKey: string }>());
  const retryFailedRef = useRef(() => {});
  const pageLoaded = useCallback((pageKeys: Iterable<string>) => {
    if (failedPagesRef.current.size === 0) return;
    for (const pageKey of pageKeys) failedPagesRef.current.delete(pageKey);
    if (failedPagesRef.current.size === 0) dismissToast(LOAD_FAILED_TOAST);
  }, []);

  const loadPageAnnotations = useCallback(
    ({
      floorId,
      pageIndex,
      pageKey,
    }: {
      floorId: string | null;
      pageIndex: number;
      pageKey: string;
    }) => {
      if (!lazyLoad || !walkthroughId) return;
      if (pageRequestCacheRef.current.has(pageKey)) return;

      const isCurrent = () => pageRequestCacheRef.current.get(pageKey) === request;
      const request: Promise<void> = fetchPageAnnotations(
        pageAnnotationsApiUrl({ walkthroughId, floorId, pageIndex }),
      )
        .then((annotations) => {
          // A newer read of this page is on its way.
          if (!isCurrent()) return;
          setLoadedAnnotationsByPage((prev) =>
            mergeFetchedAnnotationsByPage(prev, pageKey, annotations),
          );
          pageLoaded([pageKey]);
          console.log("[draw:canvas:annotations-loaded]", {
            pageKey,
            count: annotations.length,
          });
        })
        .catch((error: unknown) => {
          if (!isCurrent()) return;
          pageRequestCacheRef.current = new Map(
            Array.from(pageRequestCacheRef.current).filter(
              ([key]) => key !== pageKey,
            ),
          );
          console.warn("[draw:canvas:annotations-load-failed]", {
            pageKey,
            reason: error instanceof Error ? error.message : String(error),
          });
          if (!mountedRef.current) return;
          failedPagesRef.current.set(pageKey, { floorId, pageIndex, pageKey });
          const count = failedPagesRef.current.size;
          showToast(
            failureWords(`Couldn’t load the annotations on ${count === 1 ? "a page" : `${count} pages`}`, error),
            "error",
            {
              id: LOAD_FAILED_TOAST,
              duration: 0,
              action: { label: "Try again", onClick: () => retryFailedRef.current() },
            },
          );
        });

      pageRequestCacheRef.current = new Map(pageRequestCacheRef.current).set(
        pageKey,
        request,
      );
    },
    [lazyLoad, pageLoaded, walkthroughId],
  );
  useEffect(() => {
    const failedPages = failedPagesRef.current;
    const retry = () => {
      for (const page of Array.from(failedPages.values())) loadPageAnnotations(page);
    };
    mountedRef.current = true;
    retryFailedRef.current = retry;
    window.addEventListener("online", retry);
    return () => {
      mountedRef.current = false;
      window.removeEventListener("online", retry);
      if (failedPages.size > 0) dismissToast(LOAD_FAILED_TOAST);
      failedPages.clear();
    };
  }, [loadPageAnnotations]);

  // The server changed marks itself: a duplicated page shows, and is read,
  // before the server has copied its marks. Read the pages already read again.
  useEffect(() => {
    if (!lazyLoad || !walkthroughId) return;
    return addWalkthroughEventListener("walkthrough.content.reload", ({ detail }) => {
      if (detail?.walkthroughId !== walkthroughId) return;
      const pageKeys = Array.from(pageRequestCacheRef.current.keys());
      pageRequestCacheRef.current = new Map();
      for (const pageKey of pageKeys) {
        const split = pageKey.lastIndexOf(":");
        const floor = pageKey.slice(0, split);
        loadPageAnnotations({
          floorId: floor === "all" ? null : floor,
          pageIndex: Number(pageKey.slice(split + 1)),
          pageKey,
        });
      }
    });
  }, [lazyLoad, loadPageAnnotations, walkthroughId]);

  // Every sheet's marks at once, for the Markups list. Sheets already loaded
  // keep their copy; the rest are filled in and skip their own fetch later.
  const loadAllAnnotations = useCallback(async () => {
    if (!walkthroughId) return;
    if (!lazyLoad) return;
    const response = await fetch(allAnnotationsApiUrl(walkthroughId), {
      credentials: "same-origin",
      headers: { Accept: "application/json" },
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const payload = (await response.json()) as {
      annotationsByPage?: Record<string, AnnotationRecord[]>;
    };
    const byPage =
      payload.annotationsByPage && typeof payload.annotationsByPage === "object"
        ? payload.annotationsByPage
        : {};
    pageLoaded(Array.from(failedPagesRef.current.keys()));
    const fresh = Object.entries(byPage).filter(
      ([pageKey, list]) =>
        Array.isArray(list) && !pageRequestCacheRef.current.has(pageKey),
    );
    if (fresh.length === 0) return;
    const nextCache = new Map(pageRequestCacheRef.current);
    for (const [pageKey] of fresh) nextCache.set(pageKey, Promise.resolve());
    pageRequestCacheRef.current = nextCache;
    setLoadedAnnotationsByPage((prev) => {
      let next = prev;
      for (const [pageKey, list] of fresh) {
        next = mergeFetchedAnnotationsByPage(next, pageKey, list);
      }
      return next;
    });
  }, [lazyLoad, pageLoaded, walkthroughId]);

  const removeOptimisticAnnotation = useCallback((annotationId: string) => {
    setOptimisticAdded((prev) => {
      const next = new Map(prev);
      next.delete(annotationId);
      return next;
    });
    setSelectedAnnotationIds((current) => {
      if (!current.has(annotationId)) return current;
      const next = new Set(current);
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

  // Marks another person drew, changed or deleted while the walk is open.
  const takeLiveMarks = useCallback(
    async (marks: LiveMark[]) => {
      // A page still being read may answer with how it was a moment ago.
      await Promise.all(marks.map(({ record }) => record && pageRequestCacheRef.current.get(annotationPageKey(record))));
      const gone = marks.filter(({ record }) => !record).map(({ id }) => id);
      const here = marks.flatMap(({ record }) => record ?? []);
      const settled = new Set(marks.filter(({ settles }) => settles).map(({ id }) => id));
      if (here.length > 0) {
        // A page not read yet brings its marks when it is.
        const read = here.filter((mark) => pageRequestCacheRef.current.has(annotationPageKey(mark)));
        setLoadedAnnotationsByPage((prev) => mergeLiveMarks(prev, read));
        setOptimisticUpdated((prev) => {
          const old = here.filter((mark) => prev.has(mark.id) &&
            (settled.has(mark.id) || (prev.get(mark.id)!.revision ?? 0) < (mark.revision ?? 0)));
          if (old.length === 0) return prev;
          const next = new Map(prev);
          for (const mark of old) next.delete(mark.id);
          return next;
        });
        setOptimisticDeleted((prev) => {
          if (!here.some((mark) => prev.has(mark.id))) return prev;
          const next = new Set(prev);
          for (const mark of here) next.delete(mark.id);
          return next;
        });
      }
      if (gone.length > 0) markAnnotationsDeletedFromEvent(gone);
    },
    [markAnnotationsDeletedFromEvent],
  );

  // A pick of one group member picks the whole group (Nightly).
  const effectiveByPageRef = useRef<Record<string, AnnotationRecord[]>>({});
  const withGroups = useCallback(
    (ids: readonly string[]) =>
      isWebFeatureOn("group-marks") ? expandGroupSelection(ids, effectiveByPageRef.current) : [...ids],
    [],
  );

  const selectAnnotation = useCallback(
    (annotationId: string) => {
      const annotationIds = withGroups([annotationId]);
      setSelectedAnnotationIds(new Set(annotationIds));
      if (walkthroughId && ownsActiveViewer) {
        replaceMarkSelection(walkthroughId, {nativeIds:annotationIds});
      }
      console.log("[draw:canvas:annotation-selected]", { annotationId });
    },
    [ownsActiveViewer, walkthroughId, withGroups],
  );

  const selectedRef = useRef(selectedAnnotationIds);
  useLayoutEffect(() => {
    selectedRef.current = selectedAnnotationIds;
  }, [selectedAnnotationIds]);

  // Survey: Shift-click adds a mark (and its group) to the pick, Alt-click
  // takes it out.
  const changeSelection = useCallback(
    (annotationId: string, change: "add" | "remove") => {
      if (change === "add" && pickIsOnAnotherPage(annotationId, selectedRef.current)) {
        selectAnnotation(annotationId);
        return;
      }
      setSelectedAnnotationIds((previous) => {
        const ids = withGroups([annotationId]);
        const next = new Set(previous);
        for (const id of ids) {
          if (change === "add") next.add(id);
          else next.delete(id);
        }
        if (walkthroughId && ownsActiveViewer) {
          queueMicrotask(() =>
            dispatchWalkthroughEvent("walkthrough.annotations.selection.changed", {
              walkthroughId,
              annotationIds: [...next],
            }),
          );
        }
        return next;
      });
    },
    [ownsActiveViewer, selectAnnotation, walkthroughId, withGroups],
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
        setSelectedAnnotationIds(new Set(withGroups(detail.annotationIds ?? [])));
      },
    );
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
    };
  }, [markAnnotationsDeletedFromEvent, ownsActiveViewer, walkthroughId, withGroups]);

  // Changes undone while they are still being saved: how their marks were.
  const [undoneWhileSaving, setUndoneWhileSaving] = useState<readonly UndoneMarks[]>([]);
  const showUndoneWhileSaving = useCallback((marks: UndoneMarks, undone: boolean) => {
    setUndoneWhileSaving((now) => {
      const rest = now.filter((other) => other !== marks);
      return undone ? [...rest, marks] : rest.length === now.length ? now : rest;
    });
  }, []);

  const recordsByPage = useMemo(
    () =>
      withUndoneMarks(mergeEffectiveAnnotations(
        loadedAnnotationsByPage,
        optimisticAdded,
        optimisticDeleted,
        optimisticUpdated,
      ), undoneWhileSaving),
    [
      undoneWhileSaving,
      loadedAnnotationsByPage,
      optimisticAdded,
      optimisticDeleted,
      optimisticUpdated,
    ],
  );

  const recordsRef = useRef(recordsByPage);
  useEffect(() => {
    recordsRef.current = recordsByPage;
  }, [recordsByPage]);
  const shownRevision = useCallback(
    (annotationId: string) => {
      for (const rows of Object.values(recordsRef.current)) {
        const mark = rows.find((row) => row.id === annotationId);
        if (mark) return mark.revision;
      }
      return undefined;
    },
    [],
  );

  // A stored page scale is sheet metadata. Keep it out of pick, paint and markup lists.
  const { committedByPage, scaleRecords } = useMemo(() => {
    const committedByPage: Record<string, AnnotationRecord[]> = {};
    const scaleRecords: Record<string, AnnotationRecord> = {};
    for (const [page, rows] of Object.entries(recordsByPage)) {
      committedByPage[page] = rows.filter((row) => {
        if (!row.stroke.pageScale) return true;
        if (!scaleRecords[page] || row.updated_at >= scaleRecords[page].updated_at) scaleRecords[page] = row;
        return false;
      });
    }
    return { committedByPage, scaleRecords };
  }, [recordsByPage]);

  const opacityShownByPage = useMemo(() => {
    if (!ownsActiveViewer || opacityPreview?.ids !== selectedAnnotationIds) return committedByPage;
    const next = { ...committedByPage };
    for (const [page, rows] of Object.entries(committedByPage)) {
      if (!rows.some((row) => opacityPreview.ids.has(row.id))) continue;
      next[page] = rows.map((row) => {
        if (!opacityPreview.ids.has(row.id)) return row;
        const stroke = strokeWithOpacity(row.stroke, opacityPreview.channel, opacityPreview.value);
        return stroke === row.stroke ? row : { ...row, stroke };
      });
    }
    return next;
  }, [opacityPreview, ownsActiveViewer, committedByPage, selectedAnnotationIds]);

  const effectiveByPage = useMemo(() => {
    if (!ownsActiveViewer || stylePreview?.ids !== selectedAnnotationIds) return opacityShownByPage;
    const { strokes } = stylePreview;
    return Object.fromEntries(
      Object.entries(opacityShownByPage).map(([page, rows]) => [
        page,
        rows.some((row) => strokes.has(row.id))
          ? rows.map((row) => (strokes.has(row.id) ? { ...row, stroke: strokes.get(row.id)! } : row))
          : rows,
      ]),
    );
  }, [opacityShownByPage, ownsActiveViewer, selectedAnnotationIds, stylePreview]);

  /** The mark as saved, whatever a preview shows. */
  const savedAnnotation = useCallback(
    (annotation: AnnotationRecord) =>
      Object.values(effectiveByPageRef.current).flat().find((row) => row.id === annotation.id) ?? annotation,
    [],
  );

  useEffect(() => {
    effectiveByPageRef.current = committedByPage;
  }, [committedByPage]);

  useEffect(() => {
    if (!walkthroughId || !ownsActiveViewer) return;
    dispatchWalkthroughEvent("walkthrough.annotations.available.changed", {
      walkthroughId,
      annotationIds: annotationIdsForAvailableEvent(committedByPage),
    });
  }, [committedByPage, ownsActiveViewer, walkthroughId]);

  return {
    effectiveByPage,
    scaleRecords,
    selectedAnnotationIds,
    previewStrokes,
    savedAnnotation,
    addOptimisticAnnotation,
    replaceOptimisticAnnotation,
    removeOptimisticAnnotation,
    markAnnotationDeleted,
    restoreAnnotationDeleted,
    setAnnotationPatch,
    showUndoneWhileSaving,
    selectAnnotation,
    changeSelection,
    clearSelection,
    loadPageAnnotations,
    loadAllAnnotations,
    takeLiveMarks,
    shownRevision,
  };
}
