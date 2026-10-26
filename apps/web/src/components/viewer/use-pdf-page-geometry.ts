"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { flushSync } from "react-dom";
import type { PdfPageSize } from "./pdf-base-scale-model";
import {
  createPdfPageGeometryCache,
  loadPdfPageGeometry,
  type PdfGeometryDocument,
  type PdfPageGeometryCache,
} from "./pdf-page-geometry";

type PdfPageGeometry = {
  file: string;
  defaultPageSize: PdfPageSize | null;
  pageSizes: Record<number, PdfPageSize>;
};

type PdfGeometrySession = {
  file: string;
  document: PdfGeometryDocument;
  abortController: AbortController;
};

export type PdfPageGeometryPreparationResult = {
  file: string;
  lastPageIndex: number;
  current: boolean;
  complete: boolean;
  exact: boolean;
  missingPageIndices: number[];
};

function samePageSize(left: PdfPageSize | undefined, right: PdfPageSize) {
  return left?.width === right.width && left.height === right.height;
}

function missingGeometryThrough(
  pageSizes: Record<number, PdfPageSize>,
  lastPageIndex: number,
) {
  return Array.from({ length: lastPageIndex + 1 }, (_, index) => index).filter(
    (index) => pageSizes[index] === undefined,
  );
}

function preparationResult({
  file,
  lastPageIndex,
  current,
  complete,
  pageSizes,
}: {
  file: string;
  lastPageIndex: number;
  current: boolean;
  complete: boolean;
  pageSizes: Record<number, PdfPageSize>;
}): PdfPageGeometryPreparationResult {
  const missingPageIndices = missingGeometryThrough(pageSizes, lastPageIndex);
  return {
    file,
    lastPageIndex,
    current,
    complete,
    exact: current && complete && missingPageIndices.length === 0,
    missingPageIndices,
  };
}

function yieldBackgroundGeometryBatch() {
  return new Promise<void>((resolve) => {
    window.setTimeout(resolve, 0);
  });
}

export function usePdfPageGeometry({
  file,
  firstPageReady,
  isActive,
}: {
  file: string;
  firstPageReady: boolean;
  isActive: boolean;
}) {
  const [geometry, setGeometry] = useState<PdfPageGeometry>({
    file,
    defaultPageSize: null,
    pageSizes: {},
  });
  // This ref intentionally advances only after layout commit. Jump callers
  // must never mistake speculative/concurrent state for measured DOM geometry.
  const geometryRef = useRef(geometry);
  const documentRef = useRef<PdfGeometrySession | null>(null);
  const documentLoadRef = useRef({
    disposed: false,
    failed: false,
    waiters: new Set<(ready: boolean) => void>(),
  });
  const settleDocumentLoad = useCallback((ready: boolean) => {
    for (const resolve of documentLoadRef.current.waiters) resolve(ready);
    documentLoadRef.current.waiters.clear();
  }, []);
  const waitForDocument = useCallback((): Promise<boolean> => {
    if (documentLoadRef.current.disposed || documentLoadRef.current.failed) {
      return Promise.resolve(false);
    }
    if (documentRef.current?.file === file) return Promise.resolve(true);
    return new Promise((resolve) => documentLoadRef.current.waiters.add(resolve));
  }, [file]);
  const handleDocumentError = useCallback(() => {
    documentLoadRef.current.failed = true;
    settleDocumentLoad(false);
  }, [settleDocumentLoad]);

  const pageGeometryCacheRef = useRef<{
    session: PdfGeometrySession;
    cache: PdfPageGeometryCache;
  } | null>(null);

  useLayoutEffect(() => {
    geometryRef.current = geometry;
  }, [geometry]);

  useEffect(() => {
    const load = documentLoadRef.current;
    load.disposed = false;
    return () => {
      load.disposed = true;
      settleDocumentLoad(false);
      if (documentRef.current?.file === file) {
        documentRef.current.abortController.abort();
        documentRef.current = null;
      }
    };
  }, [file, settleDocumentLoad]);

  const handleDocumentLoad = useCallback(
    (document: PdfGeometryDocument) => {
      if (documentLoadRef.current.disposed) return;
      const previous = documentRef.current;
      if (previous?.file === file && previous.document === document) return;

      previous?.abortController.abort();
      const session = { file, document, abortController: new AbortController() };
      documentRef.current = session;
      documentLoadRef.current.failed = false;
      settleDocumentLoad(true);
      pageGeometryCacheRef.current = {
        session,
        cache: createPdfPageGeometryCache({
          isCurrent: () =>
            documentRef.current === session &&
            !session.abortController.signal.aborted,
        }),
      };
    },
    [file, settleDocumentLoad],
  );

  const handlePageLoadSuccess = useCallback(
    (pageIndex: number, naturalSize: PdfPageSize) => {
      setGeometry((previous) => {
        const current =
          previous.file === file
            ? previous
            : { file, defaultPageSize: null, pageSizes: {} };
        const nextDefaultPageSize =
          pageIndex === 0 ? naturalSize : current.defaultPageSize;
        if (
          samePageSize(current.pageSizes[pageIndex], naturalSize) &&
          (pageIndex !== 0 ||
            samePageSize(current.defaultPageSize ?? undefined, naturalSize))
        ) {
          return current;
        }
        return {
          file,
          defaultPageSize: nextDefaultPageSize,
          pageSizes: { ...current.pageSizes, [pageIndex]: naturalSize },
        };
      });
    },
    [file],
  );

  useEffect(() => {
    if (!isActive || !firstPageReady) return;
    const session = documentRef.current;
    const cacheState = pageGeometryCacheRef.current;
    if (
      !session ||
      session.file !== file ||
      !cacheState ||
      cacheState.session !== session
    ) {
      return;
    }

    let cancelled = false;
    const loadGeometry = () => {
      if (cancelled) return;
      void loadPdfPageGeometry({
        document: session.document,
        isStale: () => cancelled || documentRef.current !== session,
        cache: cacheState.cache,
        signal: session.abortController.signal,
        priority: "background",
        yieldBetweenBatches: yieldBackgroundGeometryBatch,
      }).then((result) => {
        if (
          cancelled ||
          !result.complete ||
          documentRef.current !== session ||
          Object.keys(result.sizes).length === 0
        ) {
          return;
        }
        setGeometry((previous) => {
          if (previous.file !== file) return previous;
          return {
            ...previous,
            pageSizes: { ...previous.pageSizes, ...result.sizes },
          };
        });
      });
    };

    let cancelScheduled: () => void;
    if (typeof window.requestIdleCallback === "function") {
      const idleId = window.requestIdleCallback(loadGeometry, { timeout: 500 });
      cancelScheduled = () => window.cancelIdleCallback(idleId);
    } else {
      const timeoutId = window.setTimeout(loadGeometry, 0);
      cancelScheduled = () => window.clearTimeout(timeoutId);
    }

    return () => {
      cancelled = true;
      cancelScheduled();
    };
  }, [file, firstPageReady, isActive]);

  const preparePageGeometry = useCallback(
    async (pageIndex: number): Promise<PdfPageGeometryPreparationResult> => {
      const session = documentRef.current;
      const lastPageIndex = session
        ? Math.min(
            Math.max(0, pageIndex),
            Math.max(0, session.document.numPages - 1),
          )
        : Math.max(0, pageIndex);
      const committedGeometry = geometryRef.current;
      if (!session || session.file !== file) {
        return preparationResult({
          file,
          lastPageIndex,
          current: false,
          complete: false,
          pageSizes:
            committedGeometry.file === file
              ? committedGeometry.pageSizes
              : {},
        });
      }

      const missingBeforeLoad = missingGeometryThrough(
        committedGeometry.file === file ? committedGeometry.pageSizes : {},
        lastPageIndex,
      );
      if (missingBeforeLoad.length === 0) {
        return preparationResult({
          file,
          lastPageIndex,
          current: true,
          complete: true,
          pageSizes: committedGeometry.pageSizes,
        });
      }

      const cacheState = pageGeometryCacheRef.current;
      const result = await loadPdfPageGeometry({
        document: session.document,
        isStale: () => documentRef.current !== session,
        firstPageIndex:
          committedGeometry.file === file && committedGeometry.pageSizes[0]
            ? 1
            : 0,
        lastPageIndex,
        cache:
          cacheState?.session === session ? cacheState.cache : undefined,
        signal: session.abortController.signal,
        priority: "foreground",
      });
      if (!result.complete || documentRef.current !== session) {
        return preparationResult({
          file,
          lastPageIndex,
          current: false,
          complete: false,
          pageSizes:
            geometryRef.current.file === file
              ? geometryRef.current.pageSizes
              : {},
        });
      }

      if (Object.keys(result.sizes).length > 0) {
        // Page-jump code measures DOM immediately after this promise resolves.
        // Flush this targeted layout update so preceding mixed-size pages cannot
        // move the destination after its transform has already been calculated.
        flushSync(() => {
          setGeometry((previous) => {
            const current =
              previous.file === file
                ? previous
                : { file, defaultPageSize: null, pageSizes: {} };
            return {
              ...current,
              pageSizes: { ...current.pageSizes, ...result.sizes },
            };
          });
        });
      }

      const currentGeometry = geometryRef.current;
      const current =
        documentRef.current === session && currentGeometry.file === file;
      return preparationResult({
        file,
        lastPageIndex,
        current,
        complete: result.complete,
        pageSizes: current ? currentGeometry.pageSizes : {},
      });
    },
    [file],
  );

  const current =
    geometry.file === file
      ? geometry
      : { file, defaultPageSize: null, pageSizes: {} };

  return {
    defaultPageSize: current.defaultPageSize,
    pageSizes: current.pageSizes,
    handleDocumentLoad,
    handleDocumentError,
    waitForDocument,
    handlePageLoadSuccess,
    preparePageGeometry,
  };
}
