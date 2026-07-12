import {
  useCallback,
  useMemo,
  useRef,
  useState,
  type SetStateAction,
} from "react";
import {
  mapPdfAnnotation,
  type PdfAnnotationViewportSource,
  type PdfImportedAnnotation,
  type RawPdfAnnotation,
} from "./pdf-imported-annotations";

export type PdfAnnotationPage = PdfAnnotationViewportSource & {
  getAnnotations: (params?: { intent?: string }) => Promise<RawPdfAnnotation[]>;
};

const importedAnnotationsByPage = new Map<string, PdfImportedAnnotation[]>();

export function clearPdfImportedAnnotationCache() {
  importedAnnotationsByPage.clear();
}

export function usePdfImportedAnnotations({
  floorId,
  pageIndex,
  pageKey,
  viewportScale,
  debugLogs = false,
}: {
  floorId: string;
  pageIndex: number;
  pageKey: string;
  viewportScale: number;
  debugLogs?: boolean;
}) {
  const annotationCacheKey = useMemo(
    () => `${pageKey}:${viewportScale}`,
    [pageKey, viewportScale],
  );
  const [annotations, setAnnotationsState] = useState<PdfImportedAnnotation[]>(
    () => importedAnnotationsByPage.get(annotationCacheKey) ?? [],
  );
  const [selectedAnnotationIds, setSelectedAnnotationIdSet] = useState<
    ReadonlySet<string>
  >(
    new Set(),
  );
  const loadStartedRef = useRef(importedAnnotationsByPage.has(annotationCacheKey));
  const selectedAnnotationId = useMemo(
    () => Array.from(selectedAnnotationIds)[0] ?? null,
    [selectedAnnotationIds],
  );

  const setAnnotations = useCallback(
    (next: SetStateAction<PdfImportedAnnotation[]>) => {
      setAnnotationsState((previous) => {
        const resolved =
          typeof next === "function"
            ? (next as (previous: PdfImportedAnnotation[]) => PdfImportedAnnotation[])(
                previous,
              )
            : next;
        importedAnnotationsByPage.set(annotationCacheKey, resolved);
        return resolved;
      });
    },
    [annotationCacheKey],
  );

  const setSelectedAnnotationId = useCallback((id: string | null) => {
    setSelectedAnnotationIdSet(id ? new Set([id]) : new Set());
  }, []);

  const setSelectedAnnotationIds = useCallback((ids: string[]) => {
    setSelectedAnnotationIdSet(new Set(ids));
  }, []);

  const loadAnnotations = useCallback(
    async (page: PdfAnnotationPage) => {
      if (loadStartedRef.current) return;
      loadStartedRef.current = true;
      const startedAt = performance.now();
      try {
        const rawAnnotations = await page.getAnnotations({ intent: "display" });
        const mapped = rawAnnotations
          .map((annotation, index) =>
            mapPdfAnnotation(annotation, index, page, pageKey, viewportScale),
          )
          .filter((annotation): annotation is PdfImportedAnnotation =>
            Boolean(annotation),
          );
        setAnnotations(mapped);
        if (debugLogs) {
          console.log("[pdf:annotations:loaded]", {
            floorId,
            pageIndex,
            pageKey,
            total: rawAnnotations.length,
            selectable: mapped.length,
            ms: Math.round((performance.now() - startedAt) * 10) / 10,
            subtypes: Array.from(new Set(mapped.map((a) => a.subtype))).slice(0, 8),
          });
        }
      } catch (err) {
        loadStartedRef.current = false;
        console.warn("[pdf:annotations:load-failed]", {
          floorId,
          pageIndex,
          pageKey,
          err,
        });
      }
    },
    [debugLogs, floorId, pageIndex, pageKey, setAnnotations, viewportScale],
  );

  return {
    annotations,
    selectedAnnotationId,
    selectedAnnotationIds,
    setAnnotations,
    setSelectedAnnotationId,
    setSelectedAnnotationIds,
    loadAnnotations,
  };
}
