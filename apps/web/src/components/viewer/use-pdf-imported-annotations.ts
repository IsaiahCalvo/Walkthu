import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import {
  mapPdfAnnotation,
  type PdfAnnotationViewportSource,
  type PdfImportedAnnotation,
  type RawPdfAnnotation,
} from "./pdf-imported-annotations";
import {
  isControlledImportedPdfAnnotation,
  isWaitingRedaction,
  renderImportedPdfAnnotationAppearances,
  type PdfAnnotationAppearancePage,
  type PdfImportedAnnotationAppearance,
} from "./pdf-imported-annotation-rendering";
import { applyImportedPdfAnnotationEdits, keepNewerImportedMarks } from "./pdf-imported-annotation-edits";
import { withMarkReading } from "./selection/imported-mark-paint";
import type { MarkReading } from "@/lib/imported-mark-shape";
import { useImportedPdfAnnotationEditPageScope } from "./pdf-imported-annotation-overlay-edit-context";

export type PdfAnnotationPage = PdfAnnotationViewportSource &
  PdfAnnotationAppearancePage & {
  getAnnotations: (params?: { intent?: string }) => Promise<RawPdfAnnotation[]>;
};

type PdfAnnotationMetadataLoad = {
  mapped: PdfImportedAnnotation[];
  pageSize: { width: number; height: number } | null;
  total: number;
};

/** A loaded mark with its path and its own frame, as its picture in the file shows them. */
export function asPictured(
  loaded: PdfImportedAnnotation,
  reading: MarkReading | undefined,
  frame: PdfImportedAnnotationAppearance["sourceFrame"],
): PdfImportedAnnotation {
  const annotation = reading && !loaded.copyOrigin ? withMarkReading(loaded, reading) : loaded;
  if (!frame || annotation.sourceFrame) return annotation;
  // Saved edits use the same logical frame as the handles. The source box
  // remains axis-aligned for cropping the original PDF raster.
  return annotation.editRevision
    ? { ...annotation, sourceFrame: frame }
    : { ...annotation, ...frame, sourceFrame: frame };
}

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
  const [annotations, setAnnotationState] = useState<PdfImportedAnnotation[]>([]);
  const annotationMutationVersionRef = useRef(0);
  const setAnnotations = useCallback<
    Dispatch<SetStateAction<PdfImportedAnnotation[]>>
  >((update) => {
    annotationMutationVersionRef.current += 1;
    setAnnotationState(update);
  }, []);
  const [annotationAppearances, setAnnotationAppearances] = useState<
    ReadonlyMap<string, PdfImportedAnnotationAppearance>
  >(new Map());
  // Kept when a far page lets its pictures go: a recoloured line is drawn from these.
  const [readings, setReadings] = useState<ReadonlyMap<string, MarkReading>>(new Map());
  const [unsupportedAppearanceIds, setUnsupportedAppearanceIds] = useState<
    ReadonlySet<string>
  >(new Set());
  const [selectedAnnotationIds, setSelectedAnnotationIdSet] = useState<
    ReadonlySet<string>
  >(
    new Set(),
  );
  const [selectedAnnotationId, setSelectedAnnotationPrimaryId] = useState<
    string | null
  >(null);
  const annotationMetadataLoadRef = useRef<{
    page: PdfAnnotationPage;
    pageKey: string;
    viewportScale: number;
    promise: Promise<PdfAnnotationMetadataLoad>;
  } | null>(null);
  /** The page the marks on screen were read from: marks of another page or scale never carry over. */
  const shownMetadataRef = useRef<Promise<PdfAnnotationMetadataLoad> | null>(null);
  const annotationLoadRef = useRef<{
    page: PdfAnnotationPage;
    key: string;
    id: symbol;
    promise: Promise<PdfImportedAnnotation[]>;
  } | null>(null);
  const appearanceLoadRef = useRef<{
    page: PdfAnnotationPage;
    key: string;
    promise: Promise<void>;
  } | null>(null);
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
  const annotationEditScopeKey = useMemo(
    () => (editScope ? JSON.stringify(editScope) : "unscoped"),
    [editScope],
  );
  const annotationCacheKey = `${pageKey}\u0000${viewportScale}\u0000${annotationEditScopeKey}`;

  const setSelectedAnnotationId = useCallback((id: string | null) => {
    setSelectedAnnotationPrimaryId(id);
    setSelectedAnnotationIdSet(id ? new Set([id]) : new Set());
  }, []);

  const setSelectedAnnotationIds = useCallback((ids: string[]) => {
    setSelectedAnnotationPrimaryId(ids.at(-1) ?? null);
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
      if (
        annotationLoadRef.current?.page === page &&
        annotationLoadRef.current.key === annotationCacheKey
      ) {
        return annotationLoadRef.current.promise;
      }
      const startedAt = performance.now();
      let metadataPromise: Promise<PdfAnnotationMetadataLoad>;
      if (
        annotationMetadataLoadRef.current?.page === page &&
        annotationMetadataLoadRef.current.pageKey === pageKey &&
        annotationMetadataLoadRef.current.viewportScale === viewportScale
      ) {
        metadataPromise = annotationMetadataLoadRef.current.promise;
      } else {
        metadataPromise = (async () => {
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
          return {
            mapped,
            pageSize:
              Number.isFinite(pageWidth) &&
              pageWidth > 0 &&
              Number.isFinite(pageHeight) &&
              pageHeight > 0
                ? { width: pageWidth, height: pageHeight }
                : null,
            total: rawAnnotations.length,
          };
        })();
        annotationMetadataLoadRef.current = {
          page,
          pageKey,
          viewportScale,
          promise: metadataPromise,
        };
      }
      const loadId = Symbol("pdf-annotation-load");
      const annotationMutationVersion = annotationMutationVersionRef.current;
      const promise = (async () => {
        try {
          const { mapped, pageSize, total } = await metadataPromise;
          const hydrated =
            editScope && pageSize
              ? applyImportedPdfAnnotationEdits(
                  mapped,
                  editScope.initialEdits,
                  pageSize.width,
                  pageSize.height,
                ).map(mark => mark.copyOrigin ? { ...mark, metadata: { ...mark.metadata, viewportScale } } : mark)
              : mapped;
          if (
            annotationLoadRef.current?.id === loadId &&
            annotationMutationVersionRef.current === annotationMutationVersion
          ) {
            const readAgain = shownMetadataRef.current === metadataPromise;
            shownMetadataRef.current = metadataPromise;
            setAnnotationState((shown) => readAgain ? keepNewerImportedMarks(shown, hydrated) : hydrated);
          }
          if (debugLogs) {
            console.log("[pdf:annotations:loaded]", {
              floorId,
              pageIndex,
              pageKey,
              total,
              selectable: mapped.length,
              ms: Math.round((performance.now() - startedAt) * 10) / 10,
              subtypes: Array.from(new Set(mapped.map((a) => a.subtype))).slice(
                0,
                8,
              ),
            });
          }
          return hydrated;
        } catch (err) {
          if (annotationLoadRef.current?.id === loadId) {
            annotationLoadRef.current = null;
          }
          if (annotationMetadataLoadRef.current?.promise === metadataPromise) {
            annotationMetadataLoadRef.current = null;
          }
          console.warn("[pdf:annotations:load-failed]", {
            floorId,
            pageIndex,
            pageKey,
            err,
          });
          return [];
        }
      })();
      annotationLoadRef.current = {
        page,
        key: annotationCacheKey,
        id: loadId,
        promise,
      };
      return promise;
    },
    [
      annotationCacheKey,
      debugLogs,
      editScope,
      floorId,
      pageIndex,
      pageKey,
      viewportScale,
    ],
  );

  const loadAnnotationAppearances = useCallback(
    (page: PdfAnnotationPage) => {
      if (
        appearanceLoadRef.current?.page === page &&
        appearanceLoadRef.current.key === annotationCacheKey
      ) {
        return appearanceLoadRef.current.promise;
      }
      const retentionGeneration = appearanceRetentionRef.current.generation;
      const shouldRetainThisLoad = () =>
        appearanceRetentionRef.current.retain &&
        appearanceRetentionRef.current.generation === retentionGeneration;
      const controller = new AbortController();
      appearanceAbortRef.current?.abort();
      appearanceAbortRef.current = controller;
      const promise = (async () => {
        // Cross-sheet copies paint from their saved style. They have no
        // appearance stream in this page's PDF.js operator list.
        const mapped = (await loadAnnotations(page)).filter(mark => !mark.copyOrigin && !isWaitingRedaction(mark.subtype));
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
          setReadings(new Map([...result.appearances].flatMap(([id, { reading }]) => reading ? [[id, reading] as const] : [])));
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
      appearanceLoadRef.current = { page, key: annotationCacheKey, promise };
      return promise;
    }, [
      annotationCacheKey,
      debugLogs,
      floorId,
      loadAnnotations,
      pageIndex,
      pageKey,
    ],
  );

  const editableAnnotations = useMemo(() => annotations.map((loaded) => {
    const source = loaded.copySourceId ?? loaded.id;
    return asPictured(loaded, readings.get(source), annotationAppearances.get(source)?.sourceFrame);
  }), [annotationAppearances, annotations, readings]);

  return {
    annotations: editableAnnotations,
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
