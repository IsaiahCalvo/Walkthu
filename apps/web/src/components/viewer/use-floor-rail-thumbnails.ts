import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  loadCachedPagePreview,
  storePagePreview,
} from "@/lib/device-cache/page-preview-cache";
import type { FloorRecord } from "@/lib/walkthroughs";
import { resolveActiveFloorAsset, type SheetEntry } from "./floor-rail-model";
import {
  renderPdfThumbnail,
  type PageTextData,
  type PdfDocumentLike,
} from "./floor-rail-pdf";
import type { SheetThumbnailRecord } from "./floor-rail-sheets-panel";
import { snapshotViewerPage } from "./viewer-page-snapshot";

type ThumbnailRenderer = (
  entry: SheetEntry,
  cache: Map<string, Promise<PdfDocumentLike>>,
) => Promise<SheetThumbnailRecord | null>;

export type FloorRailThumbnailCaches = {
  pdf: Map<string, Promise<PdfDocumentLike>>;
  pageText: Map<string, Promise<PageTextData | null>>;
};

type PreviewCache = {
  load: typeof loadCachedPagePreview;
  store: typeof storePagePreview;
};

const DEVICE_PREVIEW_CACHE: PreviewCache = {
  load: loadCachedPagePreview,
  store: storePagePreview,
};

function deviceKeyFor(entry: SheetEntry) {
  return entry.assetId && entry.assetStoragePath
    ? { assetId: entry.assetId, storagePath: entry.assetStoragePath }
    : null;
}

/** Changes only when a floor's file changes, not on every data refresh. */
function floorAssetSignature(floors: FloorRecord[]) {
  return floors
    .map((floor) => {
      const asset = resolveActiveFloorAsset(floor);
      return `${floor.id}:${asset?.id ?? ""}:${asset?.storage_path ?? ""}`;
    })
    .join("|");
}

function destroyCachedPdfDocuments(
  cache: Map<string, Promise<PdfDocumentLike>>,
) {
  const pending = [...cache.values()];
  cache.clear();
  for (const promise of pending) {
    void promise
      .then((doc) => doc.destroy?.())
      .catch(() => undefined);
  }
}

export function useFloorRailThumbnails({
  floors,
  renderThumbnail = renderPdfThumbnail,
  previewCache = DEVICE_PREVIEW_CACHE,
}: {
  floors: FloorRecord[];
  renderThumbnail?: ThumbnailRenderer;
  previewCache?: PreviewCache;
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
    return () => {
      caches.pageText.clear();
      destroyCachedPdfDocuments(caches.pdf);
    };
  }, [caches]);

  const assetSignature = floorAssetSignature(floors);
  const previousSignatureRef = useRef(assetSignature);
  useEffect(() => {
    if (previousSignatureRef.current === assetSignature) return;
    previousSignatureRef.current = assetSignature;
    caches.pageText.clear();
    destroyCachedPdfDocuments(caches.pdf);
    loadingThumbsRef.current.clear();
    thumbnailsRef.current = {};
    queueMicrotask(() => setThumbnails({}));
  }, [caches, assetSignature]);

  const handleThumbnailVisible = useCallback(
    (shown: SheetEntry) => {
      if (shown.assetFormat !== "pdf") return;
      // An added page uses its source page's thumbnail: a copy shows it, a
      // blank page takes only its shape.
      const entry =
        shown.sourcePageIndex !== undefined
          ? {
              ...shown,
              blank: undefined,
              key: `${shown.floorId}:${shown.sourcePageIndex}`,
              pageIndex: shown.sourcePageIndex,
            }
          : shown;
      if (
        thumbnailsRef.current[entry.key] ||
        loadingThumbsRef.current.has(entry.key)
      ) {
        return;
      }
      loadingThumbsRef.current.add(entry.key);
      const deviceKey = deviceKeyFor(entry);
      const loadThumbnail = async () => {
        if (deviceKey) {
          const cached = await previewCache.load(deviceKey, entry.pageIndex);
          if (cached) return cached;
        }
        const drawn = shown.sourcePageIndex === undefined ? snapshotViewerPage(entry) : null;
        // Shown at once, never kept: the render below takes its place.
        if (drawn) {
          setThumbnails((current) => (current[entry.key] ? current : { ...current, [entry.key]: drawn }));
        }
        const rendered = await renderThumbnail(entry, caches.pdf);
        if (rendered && deviceKey) {
          void previewCache.store(deviceKey, entry.pageIndex, rendered);
        }
        return rendered;
      };
      loadThumbnail()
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
    [caches.pdf, previewCache, renderThumbnail],
  );

  return {
    caches,
    thumbnails,
    handleThumbnailVisible,
  };
}
