import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  mapPdfAnnotation,
  type PdfAnnotationViewportSource,
  type PdfImportedAnnotation,
  type RawPdfAnnotation,
} from "./pdf-imported-annotations";
import {
  isControlledImportedPdfAnnotation,
  renderImportedPdfAnnotationAppearances,
  type PdfAnnotationAppearancePage,
  type PdfImportedAnnotationAppearance,
} from "./pdf-imported-annotation-rendering";
import { applyImportedPdfAnnotationEdits } from "./pdf-imported-annotation-edits";
import { useImportedPdfAnnotationEditPageScope } from "./pdf-imported-annotation-overlay-edit-context";

export type PdfAnnotationPage = PdfAnnotationViewportSource &
  PdfAnnotationAppearancePage & {
  getAnnotations: (params?: { intent?: string }) => Promise<RawPdfAnnotation[]>;
};

export function usePdfImportedAnnotations({
  floorId,
  pageIndex,
  pageKey,
  viewportScale,
  retainAnnotationAppearances = true,
  debugLogs = false,
}: {
  floorId: string;
  pageIndex: number;
  pageKey: string;
  viewportScale: number;
  retainAnnotationAppearances?: boolean;
  debugLogs?: boolean;
}) {
  const editScope = useImportedPdfAnnotationEditPageScope(pageKey);
  const [annotations, setAnnotations] = useState<PdfImportedAnnotation[]>([]);
  const [annotationAppearances, setAnnotationAppearances] = useState<
    ReadonlyMap<string, PdfImportedAnnotationAppearance>
  >(new Map());
  const [unsupportedAppearanceIds, setUnsupportedAppearanceIds] = useState<
    ReadonlySet<string>
  >(new Set());
  const [selectedAnnotationIds, setSelectedAnnotationIdSet] = useState<
    ReadonlySet<string>
  >(
    new Set(),
  );
  const annotationLoadRef = useRef<Promise<PdfImportedAnnotation[]> | null>(null);
  const pageSizeRef = useRef<{ width: number; height: number } | null>(null);
  const appearanceLoadRef = useRef<Promise<void> | null>(null);
  const appearanceAbortRef = useRef<AbortController | null>(null);
  const appearanceRetentionRef = useRef({
    retain: retainAnnotationAppearances,
    generation: 0,
  });
  useLayoutEffect(() => {
    if (appearanceRetentionRef.current.retain === retainAnnotationAppearances) {
      return;
    }
    // Invalidate at commit so metadata microtasks cannot beat eviction.
    appearanceRetentionRef.current = {
      retain: retainAnnotationAppearances,
      generation: appearanceRetentionRef.current.generation + 1,
    };
  }, [retainAnnotationAppearances]);
  const appearancesRef = useRef<
    ReadonlyMap<string, PdfImportedAnnotationAppearance>
  >(new Map());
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

  useEffect(() => {
    appearancesRef.current = annotationAppearances;
  }, [annotationAppearances]);

  useLayoutEffect(
    () => () => {
      appearanceRetentionRef.current = {
        retain: false,
        generation: appearanceRetentionRef.current.generation + 1,
      };
      appearanceAbortRef.current?.abort();
      for (const appearance of appearancesRef.current.values()) {
        appearance.canvas.width = 0;
        appearance.canvas.height = 0;
      }
    },
    [],
  );

  useEffect(() => {
    if (retainAnnotationAppearances) return;
    appearanceAbortRef.current?.abort();
    appearanceAbortRef.current = null;
    appearanceLoadRef.current = null;
    if (appearancesRef.current.size === 0) return;
    for (const appearance of appearancesRef.current.values()) {
      appearance.canvas.width = 0;
      appearance.canvas.height = 0;
    }
    const emptyAppearances = new Map<string, PdfImportedAnnotationAppearance>();
    appearancesRef.current = emptyAppearances;
    setAnnotationAppearances(emptyAppearances);
    setUnsupportedAppearanceIds(
      new Set(
        annotations
          .filter((annotation) => !annotation.geometryPaths?.length)
          .map((annotation) => annotation.id),
      ),
    );
  }, [annotations, retainAnnotationAppearances]);

  const loadAnnotations = useCallback(
    (page: PdfAnnotationPage): Promise<PdfImportedAnnotation[]> => {
      if (annotationLoadRef.current) return annotationLoadRef.current;
      const startedAt = performance.now();
      const promise = (async () => {
        try {
          const rawAnnotations = await page.getAnnotations({ intent: "display" });
          const mapped = rawAnnotations
            .filter((annotation) =>
              isControlledImportedPdfAnnotation(annotation.subtype),
            )
            .map((annotation, index) =>
              mapPdfAnnotation(annotation, index, page, pageKey, viewportScale),
            )
            .filter((annotation): annotation is PdfImportedAnnotation =>
              Boolean(annotation),
            );
          const viewport = page.getViewport({ scale: viewportScale });
          const pageWidth = viewport.width ?? Number.NaN;
          const pageHeight = viewport.height ?? Number.NaN;
          pageSizeRef.current =
            Number.isFinite(pageWidth) &&
            pageWidth > 0 &&
            Number.isFinite(pageHeight) &&
            pageHeight > 0
              ? { width: pageWidth, height: pageHeight }
              : null;
          setAnnotations(
            editScope && pageSizeRef.current
              ? applyImportedPdfAnnotationEdits(
                  mapped,
                  editScope.initialEdits,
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
              subtypes: Array.from(new Set(mapped.map((a) => a.subtype))).slice(
                0,
                8,
              ),
            });
          }
          return mapped;
        } catch (err) {
          annotationLoadRef.current = null;
          console.warn("[pdf:annotations:load-failed]", {
            floorId,
            pageIndex,
            pageKey,
            err,
          });
          return [];
        }
      })();
      annotationLoadRef.current = promise;
      return promise;
    },
    [debugLogs, editScope, floorId, pageIndex, pageKey, viewportScale],
  );

  const loadAnnotationAppearances = useCallback(
    (page: PdfAnnotationPage) => {
      if (appearanceLoadRef.current) return appearanceLoadRef.current;
      const retentionGeneration = appearanceRetentionRef.current.generation;
      const shouldRetainThisLoad = () =>
        appearanceRetentionRef.current.retain &&
        appearanceRetentionRef.current.generation === retentionGeneration;
      const controller = new AbortController();
      appearanceAbortRef.current?.abort();
      appearanceAbortRef.current = controller;
      const promise = (async () => {
        const mapped = await loadAnnotations(page);
        if (
          controller.signal.aborted ||
          !shouldRetainThisLoad() ||
          mapped.length === 0
        ) {
          if (appearanceAbortRef.current === controller) {
            appearanceLoadRef.current = null;
          }
          return;
        }
        const startedAt = performance.now();
        try {
          const result = await renderImportedPdfAnnotationAppearances({
            page,
            annotations: mapped,
            signal: controller.signal,
          });
          if (controller.signal.aborted || !shouldRetainThisLoad()) {
            for (const appearance of result.appearances.values()) {
              appearance.canvas.width = 0;
              appearance.canvas.height = 0;
            }
            return;
          }
          for (const appearance of appearancesRef.current.values()) {
            appearance.canvas.width = 0;
            appearance.canvas.height = 0;
          }
          appearancesRef.current = result.appearances;
          setAnnotationAppearances(result.appearances);
          const geometryFallbackIds = new Set(
            mapped
              .filter((annotation) => annotation.geometryPaths?.length)
              .map((annotation) => annotation.id),
          );
          setUnsupportedAppearanceIds(
            new Set(
              result.unsupportedIds.filter(
                (id) => !geometryFallbackIds.has(id),
              ),
            ),
          );
          if (debugLogs) {
            console.log("[pdf:annotations:appearances-loaded]", {
              floorId,
              pageIndex,
              pageKey,
              appearanceCount: result.appearances.size,
              unsupportedCount: result.unsupportedIds.length,
              passCount: result.passCount,
              rasterScale: result.rasterScale,
              ms: Math.round((performance.now() - startedAt) * 10) / 10,
            });
          }
        } catch (err) {
          if (
            typeof err === "object" &&
            err !== null &&
            "name" in err &&
            err.name === "AbortError"
          ) {
            if (appearanceAbortRef.current === controller) {
              appearanceLoadRef.current = null;
            }
            return;
          }
          if (appearanceAbortRef.current === controller) {
            appearanceLoadRef.current = null;
          }
          console.warn("[pdf:annotations:appearance-load-failed]", {
            floorId,
            pageIndex,
            pageKey,
            err,
          });
        }
      })();
      appearanceLoadRef.current = promise;
      return promise;
    }, [debugLogs, floorId, loadAnnotations, pageIndex, pageKey],
  );

  return {
    annotations,
    annotationAppearances,
    unsupportedAppearanceIds,
    selectedAnnotationId,
    selectedAnnotationIds,
    setAnnotations,
    setSelectedAnnotationId,
    setSelectedAnnotationIds,
    loadAnnotations,
    loadAnnotationAppearances,
  };
}
