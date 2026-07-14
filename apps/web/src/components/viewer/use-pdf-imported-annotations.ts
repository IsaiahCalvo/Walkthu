import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  mapPdfAnnotation,
  type PdfAnnotationViewportSource,
  type PdfImportedAnnotation,
  type RawPdfAnnotation,
} from "./pdf-imported-annotations";
import {
  applyImportedPdfAnnotationEdits,
  type PersistedImportedPdfAnnotationEdit,
} from "./pdf-imported-annotation-edits";

const EMPTY_PERSISTED_EDITS: readonly PersistedImportedPdfAnnotationEdit[] = [];

export type PdfAnnotationPage = PdfAnnotationViewportSource & {
  getAnnotations: (params?: { intent?: string }) => Promise<RawPdfAnnotation[]>;
};

export function usePdfImportedAnnotations({
  floorId,
  pageIndex,
  pageKey,
  viewportScale,
  initialEdits = EMPTY_PERSISTED_EDITS,
  debugLogs = false,
}: {
  floorId: string;
  pageIndex: number;
  pageKey: string;
  viewportScale: number;
  initialEdits?: readonly PersistedImportedPdfAnnotationEdit[];
  debugLogs?: boolean;
}) {
  const [annotations, setAnnotations] = useState<PdfImportedAnnotation[]>([]);
  const [selectedAnnotationIds, setSelectedAnnotationIdSet] = useState<
    ReadonlySet<string>
  >(
    new Set(),
  );
  const loadStartedRef = useRef(false);
  const pageSizeRef = useRef<{ width: number; height: number } | null>(null);
  const initialEditsRef = useRef(initialEdits);
  useEffect(() => {
    initialEditsRef.current = initialEdits;
  }, [initialEdits]);
  const selectedAnnotationId = useMemo(
    () => Array.from(selectedAnnotationIds)[0] ?? null,
    [selectedAnnotationIds],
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
        const viewport = page.getViewport({ scale: viewportScale });
        const mapped = rawAnnotations
          .map((annotation, index) =>
            mapPdfAnnotation(annotation, index, page, pageKey, viewportScale),
          )
          .filter((annotation): annotation is PdfImportedAnnotation =>
            Boolean(annotation),
          );
        const pageWidth = viewport.width ?? 0;
        const pageHeight = viewport.height ?? 0;
        pageSizeRef.current =
          Number.isFinite(pageWidth) &&
          pageWidth > 0 &&
          Number.isFinite(pageHeight) &&
          pageHeight > 0
            ? { width: pageWidth, height: pageHeight }
            : null;
        setAnnotations(
          pageSizeRef.current
            ? applyImportedPdfAnnotationEdits(
                mapped,
                initialEditsRef.current,
                pageSizeRef.current.width,
                pageSizeRef.current.height,
              )
            : mapped,
        );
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
    [debugLogs, floorId, pageIndex, pageKey, viewportScale],
  );

  const applyPersistedEdits = useCallback(
    (edits: readonly PersistedImportedPdfAnnotationEdit[]) => {
      const pageSize = pageSizeRef.current;
      if (!pageSize || edits.length === 0) return;
      setAnnotations((current) =>
        applyImportedPdfAnnotationEdits(
          current,
          edits,
          pageSize.width,
          pageSize.height,
        ),
      );
    },
    [],
  );

  return {
    annotations,
    selectedAnnotationId,
    selectedAnnotationIds,
    setAnnotations,
    setSelectedAnnotationId,
    setSelectedAnnotationIds,
    loadAnnotations,
    applyPersistedEdits,
  };
}
