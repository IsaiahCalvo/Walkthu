import { useCallback, useMemo, useRef, useState } from "react";
import { listImportedAnnotationEditsAction } from "@/app/actions/annotation-actions";
import {
  applyImportedAnnotationEdits,
  type ImportedAnnotationEdit,
} from "./pdf-imported-annotation-edits";
import {
  mapPdfAnnotation,
  type PdfAnnotationViewportSource,
  type PdfImportedAnnotation,
  type RawPdfAnnotation,
} from "./pdf-imported-annotations";

export type PdfAnnotationPage = PdfAnnotationViewportSource & {
  getAnnotations: (params?: { intent?: string }) => Promise<RawPdfAnnotation[]>;
};

export function usePdfImportedAnnotations({
  floorId,
  pageIndex,
  pageKey,
  viewportScale,
  walkthroughId,
  editsEnabled = false,
  debugLogs = false,
}: {
  floorId: string;
  pageIndex: number;
  pageKey: string;
  viewportScale: number;
  /** Enables persisted-edit hydration; absent in tests and share mode. */
  walkthroughId?: string;
  /** False in readonly/share mode — the edits action requires an owner. */
  editsEnabled?: boolean;
  debugLogs?: boolean;
}) {
  const [annotations, setAnnotations] = useState<PdfImportedAnnotation[]>([]);
  const [selectedAnnotationIds, setSelectedAnnotationIdSet] = useState<
    ReadonlySet<string>
  >(
    new Set(),
  );
  const loadStartedRef = useRef(false);
  // Natural page size (viewport at viewportScale) — the coordinate space the
  // mapped annotations live in, needed to apply percent-of-page edits.
  const pageSizeRef = useRef<{ width: number; height: number } | null>(null);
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

  /** Optimistically apply (or roll back) edits to the loaded annotations. */
  const applyEditsLocal = useCallback((edits: ImportedAnnotationEdit[]) => {
    const pageSize = pageSizeRef.current;
    if (!pageSize || edits.length === 0) return;
    setAnnotations((prev) =>
      applyImportedAnnotationEdits(prev, edits, pageSize.width, pageSize.height),
    );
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

        const viewport = page.getViewport({ scale: viewportScale });
        if (
          typeof viewport.width === "number" &&
          typeof viewport.height === "number" &&
          viewport.width > 0 &&
          viewport.height > 0
        ) {
          pageSizeRef.current = {
            width: viewport.width,
            height: viewport.height,
          };
        }

        let withEdits = mapped;
        const pageSize = pageSizeRef.current;
        if (editsEnabled && walkthroughId && mapped.length > 0 && pageSize) {
          try {
            const result = await listImportedAnnotationEditsAction({
              walkthroughId,
              floorId,
              pageIndex,
            });
            if (result.ok && result.edits.length > 0) {
              withEdits = applyImportedAnnotationEdits(
                mapped,
                result.edits,
                pageSize.width,
                pageSize.height,
              );
            } else if (!result.ok) {
              console.warn("[pdf:annotations:edits-load-failed]", {
                floorId,
                pageIndex,
                pageKey,
                reason: result.reason,
              });
            }
          } catch (err) {
            // Persisted edits are additive — a failed fetch should never keep
            // the raw annotations from rendering.
            console.warn("[pdf:annotations:edits-load-failed]", {
              floorId,
              pageIndex,
              pageKey,
              err,
            });
          }
        }

        setAnnotations(withEdits);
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
    [debugLogs, editsEnabled, floorId, pageIndex, pageKey, viewportScale, walkthroughId],
  );

  return {
    annotations,
    selectedAnnotationId,
    selectedAnnotationIds,
    setAnnotations,
    setSelectedAnnotationId,
    setSelectedAnnotationIds,
    loadAnnotations,
    applyEditsLocal,
  };
}
