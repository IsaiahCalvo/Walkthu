import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FloorRecord } from "@/lib/walkthroughs";
import type { SheetEntry } from "./floor-rail-model";
import {
  renderPdfThumbnail,
  type PageTextData,
  type PdfDocumentLike,
} from "./floor-rail-pdf";
import type { SheetThumbnailRecord } from "./floor-rail-sheets-panel";

type ThumbnailRenderer = (
  entry: SheetEntry,
  cache: Map<string, Promise<PdfDocumentLike>>,
) => Promise<SheetThumbnailRecord | null>;

export type FloorRailThumbnailCaches = {
  pdf: Map<string, Promise<PdfDocumentLike>>;
  pageText: Map<string, Promise<PageTextData | null>>;
};

export function useFloorRailThumbnails({
  floors,
  renderThumbnail = renderPdfThumbnail,
}: {
  floors: FloorRecord[];
  renderThumbnail?: ThumbnailRenderer;
}) {
  const [thumbnails, setThumbnails] = useState<
    Record<string, SheetThumbnailRecord>
  >({});
  const thumbnailsRef = useRef(thumbnails);
  const loadingThumbsRef = useRef<Set<string>>(new Set());
  const caches = useMemo<FloorRailThumbnailCaches>(
    () => ({
      pdf: new Map<string, Promise<PdfDocumentLike>>(),
      pageText: new Map<string, Promise<PageTextData | null>>(),
    }),
    [],
  );

  useEffect(() => {
    thumbnailsRef.current = thumbnails;
  }, [thumbnails]);

  useEffect(() => {
    caches.pageText.clear();
    loadingThumbsRef.current.clear();
    thumbnailsRef.current = {};
    queueMicrotask(() => setThumbnails({}));
  }, [caches, floors]);

  const handleThumbnailVisible = useCallback(
    (entry: SheetEntry) => {
      if (entry.assetFormat !== "pdf") return;
      if (
        thumbnailsRef.current[entry.key] ||
        loadingThumbsRef.current.has(entry.key)
      ) {
        return;
      }
      loadingThumbsRef.current.add(entry.key);
      renderThumbnail(entry, caches.pdf)
        .then((thumbnail) => {
          if (!thumbnail) return;
          setThumbnails((current) => {
            const next = { ...current, [entry.key]: thumbnail };
            thumbnailsRef.current = next;
            return next;
          });
        })
        .catch(() => {
          // Keep the sheet usable if PDF.js cannot create a preview.
        })
        .finally(() => {
          loadingThumbsRef.current.delete(entry.key);
        });
    },
    [caches.pdf, renderThumbnail],
  );

  return {
    caches,
    thumbnails,
    handleThumbnailVisible,
  };
}
