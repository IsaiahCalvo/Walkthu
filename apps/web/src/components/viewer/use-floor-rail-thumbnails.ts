import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  loadCachedPagePreview,
  storePagePreview,
} from "@/lib/device-cache/page-preview-cache";
import type { FloorRecord } from "@/lib/walkthroughs";
import { useScreenDensity } from "@/vendor/survey-viewer/src/hooks/useScreenDensity";
import { resolveActiveFloorAsset, type SheetEntry } from "./floor-rail-model";
import {
  loadRailPdfPage,
  renderPdfThumbnail,
  THUMBNAIL_MAX_DPR,
  thumbnailDpr,
  thumbnailScale,
  type PageTextData,
  type PdfDocumentLike,
} from "./floor-rail-pdf";
import type { SheetThumbnailRecord } from "./floor-rail-sheets-panel";
import { drawEditedPdfPage } from "./floor-rail-edited-page";
import type { PdfEditsByPage } from "./markups/markups-store";
import type { PageSizePt } from "./stroke-layer/measure-tool";
import { canDrawPagePicture, drawPagePicture, keptPagePicture } from "./survey-engine/open-sheets";
import { snapshotViewerPage } from "./viewer-page-snapshot";

type ThumbnailRenderer = (
  entry: SheetEntry,
  cache: Map<string, Promise<PdfDocumentLike>>,
) => Promise<SheetThumbnailRecord | null>;

/** Lets a burst of changes to one page's marks land in one picture. */
const MARKS_SETTLE_MS = 150;

export type FloorRailThumbnailCaches = {
  pdf: Map<string, Promise<PdfDocumentLike>>;
  pageText: Map<string, Promise<PageTextData | null>>;
};

type EditedPage = { assetId: SheetEntry["assetId"]; picture: SheetThumbnailRecord };

export type PreviewCache = {
  load: typeof loadCachedPagePreview;
  store: typeof storePagePreview;
};

const DEVICE_PREVIEW_CACHE: PreviewCache = {
  load: loadCachedPagePreview,
  store: storePagePreview,
};

/** The open viewer's pictures of its pages; none of its work is on this thread. */
export type ViewerPictures = {
  kept: (entry: SheetEntry) => SheetThumbnailRecord | null;
  /** Null when no open viewer can draw this page. */
  draw: (entry: SheetEntry, isFirst: boolean) => Promise<SheetThumbnailRecord | null> | null;
};

const VIEWER_PICTURES: ViewerPictures = {
  kept: (entry) => keptPagePicture(entry.key) ?? snapshotViewerPage(entry),
  draw: (entry, isFirst) =>
    canDrawPagePicture(entry.key)
      ? drawPagePicture(entry.key, {
          // The size it is shown at: a bigger picture shrunk by the browser
          // fades thin plan lines to pale grey (B11).
          scaleFor: thumbnailScale,
          dpr: thumbnailDpr(),
          isFirst,
        }).catch(() => null)
      : null,
};

export function deviceKeyFor(entry: SheetEntry) {
  return entry.assetId && entry.assetStoragePath
    ? { assetId: entry.assetId, storagePath: entry.assetStoragePath }
    : null;
}

function sourceEntryOf(shown: SheetEntry): SheetEntry {
  return shown.sourcePageIndex === undefined
    ? shown
    : {
        ...shown,
        blank: undefined,
        key: `${shown.floorId}:${shown.sourcePageIndex}`,
        pageIndex: shown.sourcePageIndex,
      };
}

const NO_PDF_EDITS: PdfEditsByPage = new Map();

/** Changes when any change on the page does. */
const editsKey = (edits: NonNullable<ReturnType<PdfEditsByPage["get"]>>) =>
  edits.map(({ sourceId, revision }) => `${sourceId}@${revision}`).join("|");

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
  pdfEdits = NO_PDF_EDITS,
  renderThumbnail = renderPdfThumbnail,
  drawEditedPage = drawEditedPdfPage,
  previewCache = DEVICE_PREVIEW_CACHE,
  viewerPictures = VIEWER_PICTURES,
}: {
  floors: FloorRecord[];
  /** The changes made to the PDF's own marks: those pages are drawn again with the marks as they are now. */
  pdfEdits?: PdfEditsByPage;
  renderThumbnail?: ThumbnailRenderer;
  drawEditedPage?: typeof drawEditedPdfPage;
  previewCache?: PreviewCache;
  viewerPictures?: ViewerPictures;
}) {
  const [thumbnails, setThumbnails] = useState<
    Record<string, SheetThumbnailRecord>
  >({});
  const thumbnailsRef = useRef(thumbnails);
  const loadingThumbsRef = useRef<Set<string>>(new Set());
  // A browser zoom, or a move to another screen, draws the pictures again: the
  // rows in view ask once more (handleThumbnailVisible is a new function then).
  const density = useScreenDensity(THUMBNAIL_MAX_DPR);
  const densityRef = useRef(density);
  const drawnForRef = useRef(new Map<string, number>());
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
  useLayoutEffect(() => {
    densityRef.current = density;
  }, [density]);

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

  const showThumbnail = useCallback(
    (shown: SheetEntry) => {
      if (shown.assetFormat !== "pdf") return;
      // An added page uses its source page's thumbnail: a copy shows it, a
      // blank page takes only its shape.
      const entry = sourceEntryOf(shown);
      const loading = `${entry.key}@${density}`;
      if (
        (thumbnailsRef.current[entry.key] && drawnForRef.current.get(entry.key) === density) ||
        loadingThumbsRef.current.has(loading)
      ) {
        return;
      }
      loadingThumbsRef.current.add(loading);
      const deviceKey = deviceKeyFor(entry);
      // Shown at once, so the panel slides out filled, and never kept: the
      // device's picture or the draw below takes its place.
      const drawn = shown.sourcePageIndex === undefined ? viewerPictures.kept(entry) : null;
      if (drawn) {
        setThumbnails((current) => (current[entry.key] ? current : { ...current, [entry.key]: drawn }));
      }
      const loadThumbnail = async () => {
        const railKey = deviceKey && { ...deviceKey, rail: density };
        const cached = railKey && (await previewCache.load(railKey, entry.pageIndex));
        if (cached) return cached;
        const small = !drawn && deviceKey ? await previewCache.load(deviceKey, entry.pageIndex) : null;
        if (small) {
          setThumbnails((current) => (current[entry.key] ? current : { ...current, [entry.key]: small }));
        }
        const fromViewer = viewerPictures.draw(entry, !drawn && !small);
        const rendered = (fromViewer && (await fromViewer)) ?? (await renderThumbnail(entry, caches.pdf));
        if (rendered && railKey) {
          void previewCache.store(railKey, entry.pageIndex, rendered);
        }
        return rendered;
      };
      loadThumbnail()
        .then((thumbnail) => {
          if (!thumbnail || densityRef.current !== density) return;
          drawnForRef.current.set(entry.key, density);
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
          loadingThumbsRef.current.delete(loading);
        });
    },
    [caches.pdf, density, previewCache, renderThumbnail, viewerPictures],
  );

  // A page whose own marks were changed is drawn again without them, and the
  // marks go over it as they are now (Survey's PageMarksOverlay.jsx). Until
  // that picture is there the page keeps the one it had.
  const [editedPages, setEditedPages] = useState<Record<string, EditedPage>>({});
  const seenRef = useRef(new Map<string, SheetEntry>());
  const drawnRef = useRef(new Map<string, string>());
  const pdfEditsRef = useRef(pdfEdits);
  const drawEdited = useCallback(
    (shown: SheetEntry) => {
      const edits = pdfEditsRef.current.get(shown.key);
      if (!edits?.length || shown.assetFormat !== "pdf" || shown.blank) return;
      const wanted = `${shown.assetId}|${density}|${editsKey(edits)}`;
      if (drawnRef.current.get(shown.key) === wanted) return;
      drawnRef.current.set(shown.key, wanted);
      const current = () => drawnRef.current.get(shown.key) === wanted;
      drawEditedPage({ shown, source: sourceEntryOf(shown), edits, pdfCache: caches.pdf, previewCache, isCurrent: current })
        .then((picture) => {
          if (!picture || !current()) return;
          setEditedPages((pages) => ({ ...pages, [shown.key]: { assetId: shown.assetId, picture } }));
        })
        .catch(() => {
          // The page keeps the picture it has; the next change tries again.
          if (current()) drawnRef.current.delete(shown.key);
        });
    },
    [caches.pdf, density, drawEditedPage, previewCache],
  );
  useEffect(() => {
    pdfEditsRef.current = pdfEdits;
    if (!pdfEdits.size) return;
    const timer = window.setTimeout(() => {
      for (const shown of seenRef.current.values()) drawEdited(shown);
    }, MARKS_SETTLE_MS);
    return () => window.clearTimeout(timer);
  }, [drawEdited, pdfEdits]);

  const handleThumbnailVisible = useCallback(
    (shown: SheetEntry) => {
      seenRef.current.set(shown.key, shown);
      showThumbnail(shown);
      drawEdited(shown);
    },
    [drawEdited, showThumbnail],
  );

  const editedThumbnails = useMemo(
    () =>
      Object.fromEntries(
        Object.entries(editedPages).flatMap(([key, { assetId, picture }]) =>
          pdfEdits.get(key)?.length && floors.some((floor) => resolveActiveFloorAsset(floor)?.id === assetId)
            ? [[key, picture]]
            : [],
        ),
      ),
    [editedPages, floors, pdfEdits],
  );

  /** A page's paper size in points, read from the file for a page the viewer hasn't shown. */
  const loadPaperSize = useCallback(
    async (shown: SheetEntry): Promise<PageSizePt | null> => {
      if (shown.blank && shown.widthPt && shown.heightPt) return { width: shown.widthPt, height: shown.heightPt };
      const page = await loadRailPdfPage(sourceEntryOf(shown), caches.pdf);
      if (!page) return null;
      const { width, height } = page.getViewport({ scale: 1 });
      return { width, height };
    },
    [caches],
  );

  return {
    caches,
    thumbnails,
    editedThumbnails,
    loadPaperSize,
    handleThumbnailVisible,
  };
}
