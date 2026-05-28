"use client";

import {
  useCallback,
  useEffect,
  memo,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from "react";
import { Document, Page, pdfjs } from "react-pdf";
import "react-pdf/dist/Page/AnnotationLayer.css";
import "react-pdf/dist/Page/TextLayer.css";
import type { RailSearchResult } from "./floor-rail-model";
import type { ToolId } from "./viewer-toolbar";
import { recordViewerPerfEvent } from "./viewer-perf-telemetry";

// CRITICAL — set in the SAME module as <Document/> mount per react-pdf v10 docs.
// CRITICAL — public/-hosted path NOT bundler-resolved; sidesteps the Turbopack
// worker bug (https://github.com/wojtekmaj/react-pdf/issues/1856).
pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

// Plan 02-26 — initial per-page rasterization fidelity. Was a constant
// `BASE_SCALE = 2.0` in Plan 02-15, became a single `committedBaseScale`
// state value in Plan 02-24, and is now a per-page `Record<pageIndex,
// number>` map keyed inside this renderer (Plan 02-26). The default for
// any page that hasn't been bumped yet is `INITIAL_BASE_SCALE`.
const INITIAL_BASE_SCALE = 2;

// Plan 02-27 — PDF.js native scale=1 is 72 DPI (PDF coordinate space);
// screens are 96+ DPI. Without this factor our "100%" renders at ~75%
// of physical print size, while Drawboard / Adobe / Foxit normalize to
// screen DPI. We inflate the CSS natural box AND multiply the
// rasterization scale so the user-visible 1.0 corresponds to a
// 96-DPI render — matches the Drawboard / Adobe "100%" baseline.
//
// Applied in two places below:
//   1. `<Page onLoadSuccess>` — multiply `originalWidth/Height` by
//      this factor before storing as `naturalSize`. All viewer-side
//      math (pan bounds, cursor anchor, fit-page, settle) consumes
//      this CSS-pixel size and therefore adapts automatically.
//   2. `<Page scale={...}>` — multiply by this factor so the
//      rasterized bitmap matches the inflated CSS box. The
//      compensation `scale(ratio)` transform is unchanged because
//      both the inner bitmap dims and the outer CSS box grew by the
//      same factor.
const PDF_DPI_FACTOR = 96 / 72;

export type PdfRendererHandle = {
  /**
   * Plan 02-26 — fired by walkthrough-viewer.tsx after the user stops
   * zooming for `RASTERIZE_SETTLE_MS` and the live display scale
   * exceeds the renderer's current bitmap fidelity. Updates ONLY the
   * pages that are currently visible in the viewport ± 1 neighbour on
   * each side. Other pages keep their existing base scale (CSS-
   * downscale of the prior bitmap is sharp until the user scrolls to
   * them, at which point the next settle bumps them). Halves or
   * quarters perceived settle time on multi-page PDFs.
   */
  commitSettle: (targetScale: number) => void;
  preparePage: (pageIndex: number, targetScale: number) => void;
};

type Props = {
  signedUrl: string;
  isActive?: boolean;
  activeTool: ToolId;
  /**
   * Plan 02-23 — the layout scale. Post Plan 02-23 the OUTER zoom layer
   * transform in walkthrough-viewer.tsx owns all user-visible scale, so
   * AssetCanvas passes `PAGE_LAYOUT_SCALE = 1` here. This is the size of
   * each page's CSS box BEFORE the outer transform applies.
   */
  scale: number;
  onPagesLoaded: (pageCount: number) => void;
  // Plan 02-16 FIX 2 — threaded down so each pageWrapper carries
  // `data-page-key="${floorId}:${pageIndex}"` matching the FloorRail key
  // shape (floor-rail.tsx:45). Plan 02-19 keeps the marker because future
  // page-aware features (active-page indicator, jump-to-page) still query it.
  floorId: string;
  /**
   * Plan 02-26 — viewer viewport ref forwarded down. Used as the
   * IntersectionObserver `root` so "visible" means "intersects the
   * viewer's viewport" rather than "intersects the browser viewport".
   * Optional because the renderer can default to `null` (browser
   * viewport) which is a sensible fallback if the consumer doesn't
   * forward a ref.
   */
  viewportRef?: RefObject<HTMLElement | null>;
  /**
   * Plan 02-26 — registration callback fired on mount with the
   * renderer's imperative handle, and on unmount with `null`. The
   * viewer (via AssetCanvas) records the handle keyed by floorId so
   * its zoom-settle effect can call `commitSettle(targetScale)` on the
   * right renderer(s). Callback-based instead of forwardRef because
   * `next/dynamic` does not forward refs cleanly through its dynamic
   * loader wrapper.
   */
  onReady?: (floorId: string, handle: PdfRendererHandle | null) => void;
  searchResultsByPage?: Record<string, RailSearchResult[]>;
  activeSearchResultId?: string | null;
};

// Plan 02-12 FIX 3 — sane default for the page-loading shimmer. US Letter
// portrait at scale=1 is 612 × 792 px in pdf.js units. The real bitmap
// replaces this once react-pdf finishes rasterizing, so any close-enough
// aspect is fine; this just avoids a 0-height collapse + content-shift.
const SHIMMER_WIDTH_PX = 612;
const SHIMMER_HEIGHT_PX = 792;
const INITIAL_RENDER_PAGE_COUNT = 6;
const SHORT_DOCUMENT_RENDER_ALL_THRESHOLD = 20;
const PRELOAD_PAGE_RADIUS = 2;
const PRELOAD_ROOT_MARGIN_PX = 1600;
const EMPTY_SEARCH_RESULTS: RailSearchResult[] = [];

type RawPdfAnnotation = {
  id?: string;
  subtype?: string;
  rect?: number[];
  titleObj?: { str?: string };
  contentsObj?: { str?: string };
  contents?: string;
  color?: Uint8ClampedArray | number[];
  borderStyle?: { width?: number };
  annotationFlags?: number;
  hasAppearance?: boolean;
  modificationDate?: string;
  inkLists?: unknown;
};

type PdfViewportWithRect = {
  convertToViewportRectangle: (rect: number[]) => number[];
  convertToViewportPoint?: (x: number, y: number) => number[];
};

type PdfPageWithAnnotations = {
  originalWidth: number;
  originalHeight: number;
  getAnnotations: (params?: { intent?: string }) => Promise<RawPdfAnnotation[]>;
  getViewport: (params: { scale: number }) => PdfViewportWithRect;
  render: (params: {
    canvasContext: CanvasRenderingContext2D;
    viewport: PdfViewportWithRect;
    transform?: number[];
  }) => { promise: Promise<void>; cancel: () => void };
};

type PdfImportedAnnotation = {
  id: string;
  subtype: string;
  label: string;
  contents: string;
  left: number;
  top: number;
  width: number;
  height: number;
  rotation: number;
  inkPaths?: Array<Array<{ x: number; y: number }>>;
  originalRect: number[];
  metadata: {
    title?: string;
    color?: string;
    borderWidth?: number;
    annotationFlags?: number;
    hasAppearance?: boolean;
    modificationDate?: string;
  };
};

type SharpPageBitmap = {
  rasterScale: number;
  dpr: number;
  bitmapWidth: number;
  bitmapHeight: number;
  objectUrl: string;
};

type HighFidelityTile = {
  key: string;
  left: number;
  top: number;
  width: number;
  height: number;
  displayedScale: number;
  rasterScale: number;
  bitmapWidth: number;
  bitmapHeight: number;
  objectUrl: string;
};

type QueuedPdfRender = {
  id: number;
  label: string;
  started: boolean;
  canceled: boolean;
  enqueuedAt: number;
  runStartedAt: number | null;
  run: () => Promise<void>;
};

let pdfRenderQueueNextId = 1;
let pdfRenderQueueActiveCount = 0;
const pdfRenderQueue: QueuedPdfRender[] = [];

function logPdfRenderQueue(event: string, extra: Record<string, unknown> = {}) {
  if (!ENABLE_PDF_DEBUG_LOGS) return;
  console.log("[pdf:render-queue]", {
    event,
    queueSize: pdfRenderQueue.length,
    activeRenderCount: pdfRenderQueueActiveCount,
    ...extra,
  });
}

function pumpPdfRenderQueue() {
  while (
    pdfRenderQueueActiveCount < PDF_RENDER_QUEUE_CONCURRENCY &&
    pdfRenderQueue.length > 0
  ) {
    const next = pdfRenderQueue.shift();
    if (!next) return;
    if (next.canceled) {
      logPdfRenderQueue("skip-canceled-before-start", {
        id: next.id,
        label: next.label,
      });
      continue;
    }

    next.started = true;
    next.runStartedAt = performance.now();
    pdfRenderQueueActiveCount += 1;
    logPdfRenderQueue("start", {
      id: next.id,
      label: next.label,
      waitMs: Math.round((next.runStartedAt - next.enqueuedAt) * 10) / 10,
    });
    void next
      .run()
      .catch((err) => {
        if (!next.canceled) {
          console.warn("[pdf:render-queue:error]", {
            id: next.id,
            label: next.label,
            err,
          });
        }
      })
      .finally(() => {
        const finishedAt = performance.now();
        pdfRenderQueueActiveCount = Math.max(0, pdfRenderQueueActiveCount - 1);
        logPdfRenderQueue("complete", {
          id: next.id,
          label: next.label,
          durationMs:
            next.runStartedAt === null
              ? null
              : Math.round((finishedAt - next.runStartedAt) * 10) / 10,
          totalMs: Math.round((finishedAt - next.enqueuedAt) * 10) / 10,
          canceled: next.canceled,
        });
        pumpPdfRenderQueue();
      });
  }
}

function enqueuePdfRender(label: string, run: () => Promise<void>) {
  const item: QueuedPdfRender = {
    id: pdfRenderQueueNextId++,
    label,
    started: false,
    canceled: false,
    enqueuedAt: performance.now(),
    runStartedAt: null,
    run,
  };
  pdfRenderQueue.push(item);
  logPdfRenderQueue("enqueue", { id: item.id, label });
  pumpPdfRenderQueue();

  return {
    cancel: (reason = "stale") => {
      if (item.canceled) return;
      item.canceled = true;
      if (!item.started) {
        const idx = pdfRenderQueue.indexOf(item);
        if (idx >= 0) pdfRenderQueue.splice(idx, 1);
      }
      logPdfRenderQueue("cancel", {
        id: item.id,
        label,
        reason,
        started: item.started,
        waitMs: item.started
          ? null
          : Math.round((performance.now() - item.enqueuedAt) * 10) / 10,
      });
    },
  };
}

function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), "image/png");
  });
}

function roundMetric(value: number): number {
  return Math.round(value * 100) / 100;
}

function qualityLabel(qualityRatio: number): "native-or-better" | "good" | "upscaled" {
  if (qualityRatio >= 1) return "native-or-better";
  if (qualityRatio >= 0.75) return "good";
  return "upscaled";
}

function isPdfRenderCancellation(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    "name" in err &&
    String((err as { name?: unknown }).name) === "RenderingCancelledException"
  );
}

// Plan 02-25 — cap react-pdf's `devicePixelRatio` prop. Without a cap,
// react-pdf multiplies the requested `<Page scale>` by the actual
// `window.devicePixelRatio`. On 4K-laptop-at-200%-scale (DPR=3) and
// `baseScale=4`, the bitmap would be `naturalW × 4 × 3 = 12×` natural —
// huge memory + slow rasterize for negligible visible gain. Capping at
// 2 keeps the bitmap ≤ `naturalW × 8` even at MAX_SCALE=4 (Plan 02-26
// raised MAX_SCALE to 5 → bitmap ≤ naturalW × 10). On Retina (DPR=2)
// and most Windows displays (DPR=1.5–2) this is a no-op.
const MAX_PDF_DEVICE_PIXEL_RATIO = 2;

// Plan 02-28 — Chrome's hard 2D canvas limit is 16384 px per side.
// PDF.js backs `<Page>` with a single 2D canvas; the bitmap dim is
// `originalDim * scale_arg * dpr`. With Plan 02-26's MAX_SCALE=15 and
// Plan 02-27's PDF_DPI_FACTOR=4/3, a US-Letter page at full zoom +
// DPR=2 was hitting 612 × 20 × 2 = 24480 px — exceeds 16384, Chrome
// silently fails the allocation, the page goes blank AND the canvas
// heap poisons subsequent allocations (toolbar SVG paths corrupt).
// Use 15000 as a conservative ceiling under Chrome's 16384 hard limit
// to keep some headroom for edge-case DPR / multiplier interactions.
const MAX_BITMAP_PX = 15000;

// Plan 02-28 — absolute rasterization-scale cap regardless of page
// size. Even on tiny pages (or pages where the bitmap math allows
// >8x), we don't gain visible fidelity past 8x — text antialiasing
// already saturates and the bitmap memory cost (linear in width ×
// height) becomes punishing. Acts as a floor on the per-page cap.
const MAX_RASTER_SCALE = 14;
const HIGH_FIDELITY_VISIBLE_ONLY_SCALE = 8;
const FULL_PAGE_RENDER_SLOW_MS = 6000;
const SCALE_EPSILON = 0.01;
const MAX_FULL_PAGE_SHARP_BITMAP_PIXELS = 24_000_000;
const HIGH_FIDELITY_TILE_DEBOUNCE_MS = 80;
const HIGH_FIDELITY_TILE_BUFFER_PX = 160;
const HIGH_FIDELITY_TILE_OVERSAMPLE = 1.5;
const HIGH_FIDELITY_INTERACTION_IDLE_MS = 250;
const PDF_RENDER_QUEUE_CONCURRENCY = 1;
const VIEWER_INTERACTION_EVENT = "walkthrough:viewer-interaction";
const ENABLE_PDF_DEBUG_LOGS = false;
const ENABLE_IMPORTED_PDF_ANNOTATION_OVERLAY = true;
const ENABLE_HIGH_FIDELITY_TILES = true;
const MAX_FULL_PAGE_SHARP_RASTER_SCALE = 6.5;
const MIN_IMPORTED_ANNOTATION_SIZE = 6;
const IMPORTED_ANNOTATION_HANDLE_SIZE = 9;

// Plan 02-30 — pageBaseScale at/above which we drop DPR to 1.
// Without this, `dpr = min(window.devicePixelRatio, 2)` is constant,
// so the bitmap dim grows linearly with `pageBaseScale × dpr`. At
// MAX_SCALE = 14 + DPR=2 + PDF_DPI_FACTOR = 4/3 a US-Letter page
// would be 612 × 14 × 4/3 × 2 ≈ 22848 px — well past Chrome's
// 16384 px hard limit; the rasterize-cap (Plan 02-28) would clamp
// at ~7.1× and we'd lose crispness past 700% (this is exactly what
// Plan 02-29 capped MAX_SCALE at 7 for).
//
// By dropping DPR to 1 at/above pageBaseScale = 7, the bitmap dim
// at 14× becomes 612 × 14 × 4/3 × 1 ≈ 11424 px — IDENTICAL to the
// 7× DPR=2 ceiling. We trade DPR multiplier for base-scale
// multiplier; both branches stay sub-16384 with comfortable
// headroom, and crispness extends from 7× to 14×.
//
// At the threshold (exactly 7×) the bitmap pixel count halves
// (DPR=2 → DPR=1). Visually it's "fine, not broken" — at 7× DPR=1
// each bitmap pixel still maps 1:1 to a screen pixel (no upscaling),
// just no sub-pixel oversampling. Settles are debounced; users
// rarely park on exact threshold scales.
const ADAPTIVE_DPR_THRESHOLD = 7;

// Plan 02-28 — compute the largest rasterization scale we can pass
// to `<Page>` (before multiplying by `PDF_DPI_FACTOR`) without the
// resulting canvas allocation exceeding `MAX_BITMAP_PX` on the page's
// longest edge. `originalW/H` are the 72-DPI logical PDF dims (the
// raw `pageProxy.originalWidth/Height` from `onLoadSuccess`, BEFORE
// the Plan 02-27 `PDF_DPI_FACTOR` inflation). The factor is
// re-applied here in the denominator because the actual `scale` prop
// we pass to `<Page>` is `rasterScale * PDF_DPI_FACTOR`.
function maxRasterScaleForPage(
  originalW: number,
  originalH: number,
  dpr: number,
): number {
  const longestEdge = Math.max(originalW, originalH);
  const safeScale = MAX_BITMAP_PX / (longestEdge * PDF_DPI_FACTOR * dpr);
  return Math.min(safeScale, MAX_RASTER_SCALE);
}

function maxFullPageSharpRasterScale(
  naturalW: number,
  naturalH: number,
  dpr: number,
): number {
  const pagePixels = naturalW * naturalH * dpr * dpr;
  if (pagePixels <= 0) return INITIAL_BASE_SCALE;
  return Math.max(
    INITIAL_BASE_SCALE,
    Math.min(
      MAX_FULL_PAGE_SHARP_RASTER_SCALE,
      Math.sqrt(MAX_FULL_PAGE_SHARP_BITMAP_PIXELS / pagePixels),
    ),
  );
}

function annotationText(annotation: RawPdfAnnotation): string {
  return (
    annotation.contentsObj?.str ??
    annotation.titleObj?.str ??
    annotation.contents ??
    annotation.subtype ??
    "PDF annotation"
  );
}

function annotationColor(annotation: RawPdfAnnotation): string | undefined {
  const color = annotation.color;
  if (!color || color.length < 3) return undefined;
  const [r, g, b] = Array.from(color).map((value) =>
    Math.max(0, Math.min(255, Math.round(value))),
  );
  return `rgb(${r}, ${g}, ${b})`;
}

function importedAnnotationEditSupport(subtype: string) {
  const normalized = subtype.toLowerCase();
  return {
    canMoveResize: true,
    canEditText:
      normalized === "freetext" ||
      normalized === "text" ||
      normalized === "popup" ||
      normalized === "stamp",
  };
}

function isPointLike(value: unknown): value is { x: number; y: number } {
  return (
    typeof value === "object" &&
    value !== null &&
    "x" in value &&
    "y" in value &&
    typeof (value as { x?: unknown }).x === "number" &&
    typeof (value as { y?: unknown }).y === "number"
  );
}

function mapInkPaths(
  annotation: RawPdfAnnotation,
  viewport: PdfViewportWithRect,
  left: number,
  top: number,
): Array<Array<{ x: number; y: number }>> | undefined {
  if (!Array.isArray(annotation.inkLists)) return undefined;
  const paths = annotation.inkLists
    .map((path) => {
      if (!Array.isArray(path)) return [];
      const points: Array<{ x: number; y: number }> = [];
      for (const point of path) {
        let x: number | null = null;
        let y: number | null = null;
        if (isPointLike(point)) {
          x = point.x;
          y = point.y;
        } else if (
          Array.isArray(point) &&
          typeof point[0] === "number" &&
          typeof point[1] === "number"
        ) {
          x = point[0];
          y = point[1];
        }
        if (x === null || y === null) continue;
        const viewportPoint = viewport.convertToViewportPoint?.(x, y) ?? [x, y];
        points.push({
          x: viewportPoint[0] - left,
          y: viewportPoint[1] - top,
        });
      }
      return points;
    })
    .filter((path) => path.length > 1);
  return paths.length ? paths : undefined;
}

function mapPdfAnnotation(
  annotation: RawPdfAnnotation,
  index: number,
  page: PdfPageWithAnnotations,
  pageKey: string,
): PdfImportedAnnotation | null {
  if (!annotation.rect || annotation.rect.length !== 4) return null;
  const viewport = page.getViewport({ scale: PDF_DPI_FACTOR });
  const [x1, y1, x2, y2] = viewport.convertToViewportRectangle(annotation.rect);
  const left = Math.min(x1, x2);
  const top = Math.min(y1, y2);
  const width = Math.abs(x2 - x1);
  const height = Math.abs(y2 - y1);
  if (width <= 0 || height <= 0) return null;
  const subtype = annotation.subtype ?? "Annotation";
  const contents = annotationText(annotation);
  return {
    id: annotation.id ?? `${pageKey}:pdf-annotation:${index}`,
    subtype,
    label: contents,
    contents,
    left,
    top,
    width,
    height,
    rotation: 0,
    inkPaths: mapInkPaths(annotation, viewport, left, top),
    originalRect: [...annotation.rect],
    metadata: {
      title: annotation.titleObj?.str,
      color: annotationColor(annotation),
      borderWidth: annotation.borderStyle?.width,
      annotationFlags: annotation.annotationFlags,
      hasAppearance: annotation.hasAppearance,
      modificationDate: annotation.modificationDate,
    },
  };
}

function PageShimmer({
  width,
  height,
}: {
  width: number;
  height: number;
}) {
  return (
    <div
      data-testid="pdf-page-shimmer"
      className="animate-pulse rounded bg-[var(--bg-elev-1)]"
      style={{ width, height }}
    />
  );
}

export function PdfRenderer({
  signedUrl,
  isActive = true,
  activeTool,
  scale,
  onPagesLoaded,
  floorId,
  viewportRef,
  onReady,
  searchResultsByPage,
  activeSearchResultId,
}: Props) {
  const [pages, setPages] = useState<number | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const onPagesLoadedRef = useRef(onPagesLoaded);
  useEffect(() => {
    onPagesLoadedRef.current = onPagesLoaded;
  }, [onPagesLoaded]);

  // Plan 02-26 — per-page rasterization fidelity. Was a single
  // `committedBaseScale` lifted to walkthrough-viewer.tsx in Plan 02-24;
  // now lives entirely inside this renderer so the settle hook can
  // update only the visible-window indices instead of every page.
  const [pageBaseScales, setPageBaseScales] = useState<Record<number, number>>({});
  const [renderedPageIndices, setRenderedPageIndices] = useState<Set<number>>(
    () =>
      new Set(
        Array.from({ length: INITIAL_RENDER_PAGE_COUNT }, (_, index) => index),
      ),
  );

  // Plan 02-26 — set of currently-intersecting page indices, populated
  // by the IntersectionObserver below. Stored in a ref because settle
  // reads it imperatively (no need to re-render when the set changes;
  // the rerender that matters is the per-page setState in commitSettle).
  const visibleIndicesRef = useRef<Set<number>>(new Set());

  // Plan 02-26 — pages count mirrored into a ref so commitSettle reads
  // a fresh value without depending on React state closure timing.
  const pagesRef = useRef<number | null>(null);
  const latestTargetRasterScaleRef = useRef(INITIAL_BASE_SCALE);
  useEffect(() => {
    pagesRef.current = pages;
  }, [pages]);

  useEffect(() => {
    if (!isActive) return;
    if (pages !== null) onPagesLoadedRef.current(pages);
  }, [isActive, pages]);

  // Plan 02-14 — react-pdf FAQ: pass a memoized object to <Document file>
  // (or a stable string). A new object literal on each render triggers a
  // re-fetch of the PDF. We pass a string so this is already stable, but
  // memoizing future-proofs against accidental literal regressions and
  // keeps a single source of truth at the top of the component.
  // Source: node_modules/react-pdf/wiki/Frequently-Asked-Questions
  // ("React-PDF reloads itself with every render or fetches a file twice").
  const file = useMemo(() => signedUrl, [signedUrl]);

  const ensurePagesReady = useCallback((indices: number[], targetScale: number) => {
    const totalPages = pagesRef.current;
    if (!totalPages) return;
    const inRange = indices.filter((i) => i >= 0 && i < totalPages);
    if (inRange.length === 0) return;

    const nextTarget = Math.max(INITIAL_BASE_SCALE, targetScale);
    latestTargetRasterScaleRef.current = Math.max(
      latestTargetRasterScaleRef.current,
      nextTarget,
    );

    setRenderedPageIndices((prev) => {
      if (inRange.every((idx) => prev.has(idx))) return prev;
      const next = new Set(prev);
      for (const idx of inRange) next.add(idx);
      return next;
    });

    setPageBaseScales((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const idx of inRange) {
        const cur = next[idx] ?? INITIAL_BASE_SCALE;
        if (nextTarget > cur) {
          next[idx] = nextTarget;
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, []);

  const refreshVisiblePages = useCallback(() => {
    const totalPages = pagesRef.current;
    if (!isActive || !totalPages) return;
    const root = viewportRef?.current ?? null;
    const viewportRect = root?.getBoundingClientRect() ?? {
      left: 0,
      top: 0,
      right: window.innerWidth,
      bottom: window.innerHeight,
    };

    const nextVisible = new Set<number>();
    const pagesToPreload = new Set<number>();
    const wrappers = document.querySelectorAll<HTMLElement>(
      `[data-page-key^="${floorId}:"]`,
    );

    for (const node of wrappers) {
      const attr = node.getAttribute("data-page-index");
      if (attr === null) continue;
      const idx = Number(attr);
      if (Number.isNaN(idx)) continue;
      const rect = node.getBoundingClientRect();
      const isIntersecting =
        rect.right > viewportRect.left &&
        rect.left < viewportRect.right &&
        rect.bottom > viewportRect.top &&
        rect.top < viewportRect.bottom;
      if (!isIntersecting) continue;

      nextVisible.add(idx);
      for (
        let target = idx - PRELOAD_PAGE_RADIUS;
        target <= idx + PRELOAD_PAGE_RADIUS;
        target += 1
      ) {
        if (target >= 0 && target < totalPages) {
          pagesToPreload.add(target);
        }
      }
    }

    visibleIndicesRef.current = nextVisible;
    if (pagesToPreload.size > 0) {
      ensurePagesReady(
        [...pagesToPreload],
        latestTargetRasterScaleRef.current,
      );
    }
  }, [ensurePagesReady, floorId, isActive, viewportRef]);

  // Plan 02-26 — IntersectionObserver wired to the viewer viewport. Each
  // BaseScalePage outer wrapper carries `data-page-index={i}`. We query
  // those nodes after pages are known, observe each one, and toggle the
  // index in `visibleIndicesRef` on entry/exit. `threshold: 0` →
  // "intersecting" means any pixel of the page wrapper is inside the
  // viewport; combined with ± 1 neighbour expansion in commitSettle this
  // gives a generous "near-visible" window without burning rasterize on
  // truly off-screen pages.
  useEffect(() => {
    if (!isActive) return;
    if (pages === null || pages === 0) return;
    const root = viewportRef?.current ?? null;
    let refreshRafId: number | null = null;
    let interactionRefreshTimer: number | null = null;
    const scheduleRefresh = () => {
      if (refreshRafId !== null) return;
      refreshRafId = window.requestAnimationFrame(() => {
        refreshRafId = null;
        refreshVisiblePages();
      });
    };
    const scheduleInteractionRefresh = () => {
      if (interactionRefreshTimer !== null) {
        window.clearTimeout(interactionRefreshTimer);
      }
      interactionRefreshTimer = window.setTimeout(() => {
        interactionRefreshTimer = null;
        scheduleRefresh();
      }, HIGH_FIDELITY_INTERACTION_IDLE_MS);
    };
    const observer = new IntersectionObserver(
      (entries) => {
        const pagesToPreload = new Set<number>();
        for (const entry of entries) {
          const attr = entry.target.getAttribute("data-page-index");
          if (attr === null) continue;
          const idx = Number(attr);
          if (Number.isNaN(idx)) continue;
          if (entry.isIntersecting) {
            visibleIndicesRef.current.add(idx);
            const totalPages = pagesRef.current;
            if (totalPages !== null) {
              for (
                let target = idx - PRELOAD_PAGE_RADIUS;
                target <= idx + PRELOAD_PAGE_RADIUS;
                target += 1
              ) {
                if (target >= 0 && target < totalPages) {
                  pagesToPreload.add(target);
                }
              }
            }
          } else {
            visibleIndicesRef.current.delete(idx);
          }
        }
        if (pagesToPreload.size > 0) {
          ensurePagesReady(
            [...pagesToPreload],
            latestTargetRasterScaleRef.current,
          );
        }
        scheduleRefresh();
      },
      { root, rootMargin: `${PRELOAD_ROOT_MARGIN_PX}px 0px`, threshold: 0 },
    );

    // Observe all pageWrappers belonging to THIS floor. Multi-floor
    // setups have multiple PdfRenderer instances; query within this
    // floor's data-page-key prefix to avoid cross-floor observation.
    const wrappers = document.querySelectorAll<HTMLElement>(
      `[data-page-key^="${floorId}:"]`,
    );
    for (const node of wrappers) {
      observer.observe(node);
    }

    scheduleRefresh();
    root?.addEventListener("scroll", scheduleRefresh, { passive: true });
    window.addEventListener(VIEWER_INTERACTION_EVENT, scheduleInteractionRefresh);

    return () => {
      observer.disconnect();
      root?.removeEventListener("scroll", scheduleRefresh);
      window.removeEventListener(
        VIEWER_INTERACTION_EVENT,
        scheduleInteractionRefresh,
      );
      if (refreshRafId !== null) window.cancelAnimationFrame(refreshRafId);
      if (interactionRefreshTimer !== null) {
        window.clearTimeout(interactionRefreshTimer);
      }
    };
  }, [ensurePagesReady, isActive, pages, floorId, refreshVisiblePages, viewportRef]);

  // Plan 02-26 — register/unregister the renderer's imperative handle
  // with the parent. Effect runs once on mount and once on unmount; the
  // handle's closure captures the per-page state setter and the
  // visibleIndicesRef, so every call sees fresh values without re-
  // registering on each render.
  useEffect(() => {
    if (!onReady) return;
    const handle: PdfRendererHandle = {
      preparePage(pageIndex: number, targetScale: number) {
        ensurePagesReady(
          [
            pageIndex - 2,
            pageIndex - 1,
            pageIndex,
            pageIndex + 1,
            pageIndex + 2,
          ],
          targetScale,
        );
      },
      commitSettle(targetScale: number) {
        const totalPages = pagesRef.current;
        if (!totalPages) return;
        latestTargetRasterScaleRef.current = Math.max(
          latestTargetRasterScaleRef.current,
          Math.max(INITIAL_BASE_SCALE, targetScale),
        );
        // Visible indices ± 1 neighbour. If no pages are intersecting
        // yet (initial load / IO hasn't fired), fall back to {0} so the
        // first page still benefits from the settle bump.
        const candidates =
          visibleIndicesRef.current.size > 0
            ? [...visibleIndicesRef.current]
            : [0];
        const viewport = viewportRef?.current ?? null;
        const viewportRect = viewport?.getBoundingClientRect() ?? null;
        const visible =
          targetScale >= HIGH_FIDELITY_VISIBLE_ONLY_SCALE && viewportRect
            ? candidates
                .map((idx) => {
                  const pageEl = document.querySelector(
                    `[data-page-key="${floorId}:${idx}"]`,
                  ) as HTMLElement | null;
                  if (!pageEl) return { idx, area: 0 };
                  const rect = pageEl.getBoundingClientRect();
                  const width = Math.max(
                    0,
                    Math.min(rect.right, viewportRect.right) -
                      Math.max(rect.left, viewportRect.left),
                  );
                  const height = Math.max(
                    0,
                    Math.min(rect.bottom, viewportRect.bottom) -
                      Math.max(rect.top, viewportRect.top),
                  );
                  return { idx, area: width * height };
                })
                .sort((a, b) => b.area - a.area)
                .slice(0, 1)
                .map((item) => item.idx)
            : candidates;
        const includeNeighbours = targetScale < HIGH_FIDELITY_VISIBLE_ONLY_SCALE;
        const targets = new Set<number>();
        for (const idx of visible) {
          if (includeNeighbours) targets.add(idx - 1);
          targets.add(idx);
          if (includeNeighbours) targets.add(idx + 1);
        }
        const inRange = [...targets].filter(
          (i) => i >= 0 && i < totalPages,
        );
        if (inRange.length === 0) return;

        ensurePagesReady(inRange, targetScale);
        if (ENABLE_PDF_DEBUG_LOGS) {
          console.log("[zoom:rasterize]", {
            floorId,
            targetIndices: inRange,
            targetScale,
            includeNeighbours,
            highFidelityVisibleOnly:
              targetScale >= HIGH_FIDELITY_VISIBLE_ONLY_SCALE,
            ts: Date.now(),
          });
        }
      },
    };
    onReady(floorId, handle);
    return () => {
      onReady(floorId, null);
    };
  }, [ensurePagesReady, floorId, onReady, viewportRef]);

  if (error) {
    return (
      <div className="rounded-md border border-[var(--destructive)] bg-[var(--destructive-bg)] px-4 py-3 text-[13px] text-[var(--text-primary)]">
        Couldn&rsquo;t load PDF{" · "}
        {error.message}
      </div>
    );
  }

  return (
    <div data-testid="pdf-renderer" data-state={isActive ? "active" : "inactive"}>
      <Document
        file={file}
        onLoadSuccess={(pdf) => {
          setPages(pdf.numPages);
          const initialCount =
            pdf.numPages <= SHORT_DOCUMENT_RENDER_ALL_THRESHOLD
              ? pdf.numPages
              : Math.min(INITIAL_RENDER_PAGE_COUNT, pdf.numPages);
          setRenderedPageIndices((prev) => {
            const targets = Array.from(
              { length: initialCount },
              (_, index) => index,
            );
            if (targets.every((index) => prev.has(index))) return prev;
            const next = new Set(prev);
            for (const index of targets) next.add(index);
            return next;
          });
        }}
        onLoadError={(e) =>
          setError(e instanceof Error ? e : new Error(String(e)))
        }
        loading={
          <PageShimmer
            width={SHIMMER_WIDTH_PX * scale}
            height={SHIMMER_HEIGHT_PX * scale}
          />
        }
        className="flex flex-col items-center gap-6"
      >
        {pages
          ? Array.from({ length: pages }, (_, i) => (
              <MemoBaseScalePage
                key={i}
                pageIndex={i}
                userScale={scale}
                baseScale={pageBaseScales[i] ?? INITIAL_BASE_SCALE}
                shouldRender={renderedPageIndices.has(i)}
                floorId={floorId}
                activeTool={activeTool}
                searchResults={
                  searchResultsByPage?.[`${floorId}:${i}`] ?? EMPTY_SEARCH_RESULTS
                }
                activeSearchResultId={activeSearchResultId ?? null}
              />
            ))
          : null}
      </Document>
    </div>
  );
}

// Plan 02-15 / 02-24 / 02-26 — Render <Page> at `baseScale` (Drawboard
// pattern); CSS-transform a per-page wrapper to bring the bitmap back
// to a natural-size CSS box. The OUTER zoom layer in
// walkthrough-viewer.tsx then scales everything by the user-visible
// scale `s`.
//
// DOM shape:
//   <outer style="width: layoutW, height: layoutH, position: relative,
//                  overflow: hidden">                       (page CSS box)
//     <inner style="width: renderW, height: renderH,
//                    transform: scale(ratio),
//                    transform-origin: top left,
//                    position: absolute, top: 0, left: 0">
//       <Page scale={baseScale} ... />                      (rasterizes at baseScale)
//     </inner>
//   </outer>
//
// where:
//   layoutW = naturalW * userScale     (page CSS box; userScale = 1 post 02-23)
//   layoutH = naturalH * userScale
//   renderW = naturalW * baseScale     (bitmap size; <Page> renders this)
//   renderH = naturalH * baseScale
//   ratio   = userScale / baseScale    (CSS transform factor)
//
// Plan 02-24 — `baseScale` is DYNAMIC (was constant 2.0 in Plan 02-15).
// Plan 02-26 — `baseScale` is now PER-PAGE (was a single shared value
// in Plan 02-24). Each <BaseScalePage> reads its scale from the
// renderer's `pageBaseScales[pageIndex]` map; on settle, only the
// visible ± 1 neighbour pages get bumped, so re-rasterize work scales
// with the visible window not the total page count. react-pdf re-keys
// its canvas when `<Page scale>` changes (per Plan 02-15 comments),
// so the next render rasterizes the bitmap at the new resolution.
//
// naturalW / naturalH come from <Page onLoadSuccess>: PageCallback exposes
// `originalWidth` / `originalHeight` (the scale=1 size) directly — see
// node_modules/react-pdf/dist/shared/types.d.ts:54-58.
//
// Until naturalSize is captured, render the existing PageShimmer at the
// SHIMMER_* defaults * userScale so the column doesn't collapse.
function BaseScalePage({
  pageIndex,
  userScale,
  baseScale,
  shouldRender,
  floorId,
  activeTool,
  searchResults,
  activeSearchResultId,
}: {
  pageIndex: number;
  userScale: number;
  baseScale: number;
  shouldRender: boolean;
  floorId: string;
  activeTool: ToolId;
  searchResults: RailSearchResult[];
  activeSearchResultId: string | null;
}) {
  const [naturalSize, setNaturalSize] = useState<{
    width: number;
    height: number;
  } | null>(null);

  // Plan 02-28 — store the raw 72-DPI `pageProxy.originalWidth/Height`
  // alongside `naturalSize` (which is post-PDF_DPI_FACTOR). The
  // rasterization cap math operates on the raw PDF-unit dims because
  // the cap denominator already multiplies by `PDF_DPI_FACTOR` (the
  // real `<Page scale>` arg is `rasterScale * PDF_DPI_FACTOR`).
  const [originalSize, setOriginalSize] = useState<{
    width: number;
    height: number;
  } | null>(null);
  const [pdfAnnotations, setPdfAnnotations] = useState<PdfImportedAnnotation[]>([]);
  const pdfPageRef = useRef<PdfPageWithAnnotations | null>(null);
  const pageShellRef = useRef<HTMLDivElement | null>(null);
  const [isPageNearViewport, setIsPageNearViewport] = useState(false);
  const [selectedPdfAnnotationId, setSelectedPdfAnnotationId] = useState<
    string | null
  >(null);
  const [highFidelityTiles, setHighFidelityTiles] = useState<
    HighFidelityTile[]
  >([]);
  const highFidelityTilesRef = useRef<HighFidelityTile[]>([]);
  const [sharpPageBitmap, setSharpPageBitmap] = useState<SharpPageBitmap | null>(
    null,
  );

  // Plan 02-28 — track previously logged rasterScale so the
  // `[zoom:rasterize-cap]` telemetry only fires on transitions, not
  // on every render.
  const lastLoggedRasterScaleRef = useRef<number | null>(null);

  // Plan 02-30 — track previously logged dpr so the `[zoom:dpr]`
  // telemetry only fires when the adaptive-DPR branch flips, not on
  // every render.
  const lastLoggedDprRef = useRef<number | null>(null);
  const renderStartedAtRef = useRef<number | null>(null);
  const annotationLoadStartedRef = useRef(false);
  const swapOldContentVisibleRef = useRef(false);
  const tileRenderGenerationRef = useRef(0);
  const fullPageRenderGenerationRef = useRef(0);

  useEffect(() => {
    const objectUrl = sharpPageBitmap?.objectUrl;
    return () => {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [sharpPageBitmap?.objectUrl]);

  const updateHighFidelityTiles = useCallback(
    (
      updater:
        | HighFidelityTile[]
        | ((prev: HighFidelityTile[]) => HighFidelityTile[]),
    ) => {
      setHighFidelityTiles((prev) => {
        const next =
          typeof updater === "function"
            ? updater(prev)
            : updater;
        const retainedUrls = new Set(next.map((tile) => tile.objectUrl));
        for (const tile of prev) {
          if (!retainedUrls.has(tile.objectUrl)) {
            URL.revokeObjectURL(tile.objectUrl);
          }
        }
        highFidelityTilesRef.current = next;
        return next;
      });
    },
    [],
  );

  useEffect(() => {
    if (!shouldRender) return;
    const node = pageShellRef.current;
    if (!node) return;
    const root = node.closest('[data-testid="viewer-viewport"]') as
      | HTMLElement
      | null;
    const observer = new IntersectionObserver(
      ([entry]) => {
        setIsPageNearViewport(Boolean(entry?.isIntersecting));
      },
      { root, rootMargin: `${PRELOAD_ROOT_MARGIN_PX}px 0px`, threshold: 0 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [shouldRender]);

  // Plan 02-28 — compute the safe rasterization scale per page.
  // Until `originalSize` lands (first onLoadSuccess), fall back to
  // `baseScale` directly — the shimmer fills the inner box at the
  // SHIMMER_* defaults and no real <Page> bitmap is allocated yet.
  // Plan 02-30 — DPR is now adaptive on `baseScale`. Below the
  // threshold we keep HiDPI (DPR=2 cap) for sub-pixel oversampling;
  // at/above the threshold we drop to DPR=1 so the bitmap pixel
  // count stays under Chrome's 16384 px limit through MAX_SCALE = 14.
  // See ADAPTIVE_DPR_THRESHOLD doc-comment for the math.
  const dpr =
    typeof window !== "undefined"
      ? baseScale < ADAPTIVE_DPR_THRESHOLD
        ? Math.min(window.devicePixelRatio, MAX_PDF_DEVICE_PIXEL_RATIO)
        : 1
      : 1;
  const safeRasterScale = originalSize
    ? Math.min(
        baseScale,
        maxRasterScaleForPage(originalSize.width, originalSize.height, dpr),
      )
    : baseScale;
  const cheapPageRasterScale = INITIAL_BASE_SCALE;
  const effectiveVisibleDpr = dpr;
  const settledRasterScale = Math.max(
    cheapPageRasterScale,
    sharpPageBitmap?.rasterScale ?? 0,
  );
  const fullPageSharpRasterScale =
    naturalSize && originalSize
      ? Math.min(
          safeRasterScale,
          maxFullPageSharpRasterScale(
            naturalSize.width,
            naturalSize.height,
            dpr,
          ),
        )
      : safeRasterScale;

  // Plan 02-28 — log when the cap activates (rasterScale < baseScale).
  // Only fires when the value transitions, not on every render.
  useEffect(() => {
    if (
      ENABLE_PDF_DEBUG_LOGS &&
      originalSize &&
      safeRasterScale < baseScale &&
      lastLoggedRasterScaleRef.current !== safeRasterScale
    ) {
      console.log("[zoom:rasterize-cap]", {
        pageIndex,
        pageBaseScale: baseScale,
        rasterScale: safeRasterScale,
        originalW: originalSize.width,
        originalH: originalSize.height,
        dpr,
      });
      lastLoggedRasterScaleRef.current = safeRasterScale;
    }
  }, [pageIndex, baseScale, safeRasterScale, originalSize, dpr]);

  // Plan 02-30 — log when the adaptive-DPR branch flips (DPR=2 ↔ DPR=1)
  // for this page. Per-page ref so we only log on actual transitions,
  // not on every render. Surfaces the threshold crossing during dev so
  // a user reporting "blur appeared at exactly X×" maps directly to a
  // log line.
  useEffect(() => {
    if (
      ENABLE_PDF_DEBUG_LOGS &&
      lastLoggedDprRef.current !== dpr
    ) {
      console.log("[zoom:dpr]", {
        pageIndex,
        pageBaseScale: baseScale,
        dpr,
        threshold: ADAPTIVE_DPR_THRESHOLD,
      });
      lastLoggedDprRef.current = dpr;
    }
  }, [pageIndex, baseScale, dpr]);

  // Outer wrapper — sized at the user-visible scale. Falls back to the
  // shimmer-sized box until onLoadSuccess fires.
  const outerWidth = (naturalSize?.width ?? SHIMMER_WIDTH_PX) * userScale;
  const outerHeight = (naturalSize?.height ?? SHIMMER_HEIGHT_PX) * userScale;

  // Inner wrapper — sized to the bitmap. Plan 02-28: was
  // `naturalW * baseScale`; now `naturalW * safeRasterScale` so the
  // inner CSS box exactly matches the bitmap CSS-px footprint that
  // PDF.js actually rasterized. The compensation transform
  // `scale(ratio = userScale / safeRasterScale)` then upscales onto
  // the outer `naturalW * userScale` box. When no cap applies
  // (`safeRasterScale === baseScale`), this is identical to before.
  const innerNaturalW = naturalSize?.width ?? SHIMMER_WIDTH_PX;
  const innerNaturalH = naturalSize?.height ?? SHIMMER_HEIGHT_PX;
  const renderWidth = innerNaturalW * cheapPageRasterScale;
  const renderHeight = innerNaturalH * cheapPageRasterScale;
  const ratio = userScale / cheapPageRasterScale;
  const pageKey = `${floorId}:${pageIndex}`;

  const loadPdfAnnotations = useCallback(
    async (page: PdfPageWithAnnotations) => {
      if (annotationLoadStartedRef.current) return;
      annotationLoadStartedRef.current = true;
      const startedAt = performance.now();
      try {
        const annotations = await page.getAnnotations({ intent: "display" });
        const mapped = annotations
          .map((annotation, index) =>
            mapPdfAnnotation(annotation, index, page, pageKey),
          )
          .filter((annotation): annotation is PdfImportedAnnotation =>
            Boolean(annotation),
          );
        setPdfAnnotations(mapped);
        if (ENABLE_PDF_DEBUG_LOGS) {
          console.log("[pdf:annotations:loaded]", {
            floorId,
            pageIndex,
            pageKey,
            total: annotations.length,
            selectable: mapped.length,
            ms: Math.round((performance.now() - startedAt) * 10) / 10,
            subtypes: Array.from(new Set(mapped.map((a) => a.subtype))).slice(0, 8),
          });
        }
      } catch (err) {
        annotationLoadStartedRef.current = false;
        console.warn("[pdf:annotations:load-failed]", {
          floorId,
          pageIndex,
          pageKey,
          err,
        });
      }
    },
    [floorId, pageIndex, pageKey],
  );

  useEffect(() => {
    if (!ENABLE_HIGH_FIDELITY_TILES) {
      if (highFidelityTilesRef.current.length > 0) {
        queueMicrotask(() => updateHighFidelityTiles([]));
      }
      return;
    }
    if (!shouldRender || !originalSize || !naturalSize) {
      queueMicrotask(() => updateHighFidelityTiles([]));
      return;
    }
    if (!isPageNearViewport) {
      queueMicrotask(() => updateHighFidelityTiles([]));
      return;
    }
    const pageNaturalWidth = naturalSize.width;
    let disposed = false;
    const renderTasks = new Set<ReturnType<PdfPageWithAnnotations["render"]>>();
    const queuedRenders = new Set<ReturnType<typeof enqueuePdfRender>>();
    let debounceTimer: number | null = null;
    let interactionBusyUntil = 0;
    let lastTileKey = "";
    const generation = ++tileRenderGenerationRef.current;

    function clearQueuedTileWork(reason: string) {
      for (const queued of queuedRenders) queued.cancel(reason);
      queuedRenders.clear();
      for (const task of renderTasks) {
        try {
          task.cancel();
        } catch {
          // Ignore stale tile cancellation.
        }
      }
      renderTasks.clear();
    }

    function scheduleTileRender(delayMs: number) {
      if (debounceTimer !== null) window.clearTimeout(debounceTimer);
      debounceTimer = window.setTimeout(() => {
        void renderVisibleTiles();
      }, delayMs);
    }

    function onViewerInteraction() {
      interactionBusyUntil = performance.now() + HIGH_FIDELITY_INTERACTION_IDLE_MS;
      lastTileKey = "";
      if (queuedRenders.size > 0 || renderTasks.size > 0) {
        clearQueuedTileWork("viewer-interaction");
      }
      scheduleTileRender(HIGH_FIDELITY_INTERACTION_IDLE_MS);
    }

    async function renderVisibleTiles() {
      const page = pdfPageRef.current;
      if (disposed) return;
      if (!page) {
        scheduleTileRender(100);
        return;
      }
      const now = performance.now();
      if (now < interactionBusyUntil) {
        scheduleTileRender(interactionBusyUntil - now);
        return;
      }
      const pageEl = pageShellRef.current;
      const viewportEl = pageEl?.closest(
        '[data-testid="viewer-viewport"]',
      ) as HTMLElement | null;
      if (!pageEl || !viewportEl) {
        scheduleTileRender(100);
        return;
      }

      const pageRect = pageEl.getBoundingClientRect();
      const viewportRect = viewportEl.getBoundingClientRect();
      const displayedScale =
        pageNaturalWidth > 0 ? pageRect.width / pageNaturalWidth : userScale;
      const baseQualityRatio =
        displayedScale > 0 ? settledRasterScale / displayedScale : 1;
      if (displayedScale <= settledRasterScale + SCALE_EPSILON) {
        recordViewerPerfEvent("pdf-fidelity", {
          stage: "full-page-sufficient",
          floorId,
          pageIndex,
          pageKey,
          percentZoom: Math.round(displayedScale * 100),
          displayedScale: roundMetric(displayedScale),
          bestRasterScale: roundMetric(settledRasterScale),
          qualityRatio: roundMetric(baseQualityRatio),
          qualityLabel: qualityLabel(baseQualityRatio),
          tileCount: 0,
        });
        if (highFidelityTilesRef.current.length > 0) {
          updateHighFidelityTiles([]);
        }
        return;
      }
      if (
        pageRect.right <= viewportRect.left ||
        pageRect.left >= viewportRect.right ||
        pageRect.bottom <= viewportRect.top ||
        pageRect.top >= viewportRect.bottom
      ) {
        if (highFidelityTilesRef.current.length > 0) {
          updateHighFidelityTiles([]);
        }
        return;
      }

      const bufferPx = HIGH_FIDELITY_TILE_BUFFER_PX;
      const visibleLeftPx = Math.max(
        0,
        viewportRect.left - pageRect.left - bufferPx,
      );
      const visibleTopPx = Math.max(
        0,
        viewportRect.top - pageRect.top - bufferPx,
      );
      const visibleRightPx = Math.min(
        pageRect.width,
        viewportRect.right - pageRect.left + bufferPx,
      );
      const visibleBottomPx = Math.min(
        pageRect.height,
        viewportRect.bottom - pageRect.top + bufferPx,
      );

      const viewportCenterX =
        Math.max(viewportRect.left, pageRect.left) +
        Math.max(
          0,
          Math.min(viewportRect.right, pageRect.right) -
            Math.max(viewportRect.left, pageRect.left),
        ) /
          2 -
        pageRect.left;
      const viewportCenterY =
        Math.max(viewportRect.top, pageRect.top) +
        Math.max(
          0,
          Math.min(viewportRect.bottom, pageRect.bottom) -
            Math.max(viewportRect.top, pageRect.top),
        ) /
          2 -
        pageRect.top;

      const regionKey = [
        Math.round(visibleLeftPx),
        Math.round(visibleTopPx),
        Math.round(visibleRightPx),
        Math.round(visibleBottomPx),
        Math.round(displayedScale * 100),
      ].join(":");
      if (regionKey === lastTileKey) return;
      lastTileKey = regionKey;
      clearQueuedTileWork("stale-tile-region");

      const tileSpecs: Array<{
        key: string;
        leftPx: number;
        topPx: number;
        rightPx: number;
        bottomPx: number;
        priority: number;
      }> = [
        {
          key: [
            Math.round(visibleLeftPx),
            Math.round(visibleTopPx),
            Math.round(visibleRightPx),
            Math.round(visibleBottomPx),
            Math.round(displayedScale * 100),
          ].join(":"),
          leftPx: visibleLeftPx,
          topPx: visibleTopPx,
          rightPx: visibleRightPx,
          bottomPx: visibleBottomPx,
          priority: Math.hypot(
            (visibleLeftPx + visibleRightPx) / 2 - viewportCenterX,
            (visibleTopPx + visibleBottomPx) / 2 - viewportCenterY,
          ),
        },
      ];
      tileSpecs.sort((a, b) => a.priority - b.priority);
      const plannedTileKeys = new Set(tileSpecs.map((tile) => tile.key));
      const plannedTileRasterScale =
        displayedScale * HIGH_FIDELITY_TILE_OVERSAMPLE;
      const plannedQualityRatio =
        displayedScale > 0 ? plannedTileRasterScale / displayedScale : 1;
      recordViewerPerfEvent("pdf-fidelity", {
        stage: "tile-plan",
        floorId,
        pageIndex,
        pageKey,
        percentZoom: Math.round(displayedScale * 100),
        displayedScale: roundMetric(displayedScale),
        fullPageRasterScale: roundMetric(settledRasterScale),
        tileRasterScale: roundMetric(plannedTileRasterScale),
        qualityRatio: roundMetric(plannedQualityRatio),
        qualityLabel: qualityLabel(plannedQualityRatio),
        tileCount: tileSpecs.length,
        regionWidthPx: Math.round(visibleRightPx - visibleLeftPx),
        regionHeightPx: Math.round(visibleBottomPx - visibleTopPx),
      });

      if (ENABLE_PDF_DEBUG_LOGS) {
        console.log("[pdf:high-fidelity-tiles:plan]", {
          floorId,
          pageIndex,
          pageKey,
          displayedScale,
          fullPageRasterScale: safeRasterScale,
          tileCount: tileSpecs.length,
          regionWidthPx: Math.round(visibleRightPx - visibleLeftPx),
          regionHeightPx: Math.round(visibleBottomPx - visibleTopPx),
          oldContentVisible: Boolean(
            pageEl.querySelector("canvas, [data-pdf-sharp-page-bitmap]"),
          ),
        });
      }

      for (const spec of tileSpecs) {
        const tileNaturalLeft = spec.leftPx / displayedScale;
        const tileNaturalTop = spec.topPx / displayedScale;
        const tileNaturalWidth = Math.max(
          1,
          (spec.rightPx - spec.leftPx) / displayedScale,
        );
        const tileNaturalHeight = Math.max(
          1,
          (spec.bottomPx - spec.topPx) / displayedScale,
        );
        const tileScreenLeft = tileNaturalLeft;
        const tileScreenTop = tileNaturalTop;
        const tileScreenWidth = tileNaturalWidth;
        const tileScreenHeight = tileNaturalHeight;
        const tileRasterScale = displayedScale * HIGH_FIDELITY_TILE_OVERSAMPLE;
        const bitmapWidth = Math.ceil(tileNaturalWidth * tileRasterScale);
        const bitmapHeight = Math.ceil(tileNaturalHeight * tileRasterScale);
        if (bitmapWidth <= 1 || bitmapHeight <= 1) continue;

        const queuedRender = enqueuePdfRender(`tile:${pageKey}:${spec.key}`, async () => {
          if (disposed || generation !== tileRenderGenerationRef.current) {
            logPdfRenderQueue("stale-tile-before-render", { pageKey });
            return;
          }
          const canvas = document.createElement("canvas");
          canvas.width = bitmapWidth;
          canvas.height = bitmapHeight;
          const ctx = canvas.getContext("2d", { alpha: false });
          if (!ctx) return;
          ctx.fillStyle = "#fff";
          ctx.fillRect(0, 0, bitmapWidth, bitmapHeight);

          const startedAt = performance.now();
          const oldContentVisible = Boolean(
            pageEl.querySelector("canvas, [data-pdf-sharp-page-bitmap]"),
          );
          if (ENABLE_PDF_DEBUG_LOGS) {
            console.log("[pdf:high-fidelity-tile:start]", {
              floorId,
              pageIndex,
              pageKey,
              tileKey: spec.key,
              displayedScale,
              fullPageRasterScale: safeRasterScale,
              tileRasterScale,
              oversample: HIGH_FIDELITY_TILE_OVERSAMPLE,
              bitmapWidth,
              bitmapHeight,
              priority: Math.round(spec.priority),
              oldContentVisible,
            });
          }

          const renderTask = page.render({
            canvasContext: ctx,
            viewport: page.getViewport({ scale: tileRasterScale * PDF_DPI_FACTOR }),
            transform: [
              1,
              0,
              0,
              1,
              -tileNaturalLeft * tileRasterScale,
              -tileNaturalTop * tileRasterScale,
            ],
          });
          renderTasks.add(renderTask);
          try {
            await renderTask.promise;
          } catch (err) {
            if (disposed || generation !== tileRenderGenerationRef.current) {
              return;
            }
            if (isPdfRenderCancellation(err)) return;
            console.warn("[pdf:high-fidelity-tile:failed]", {
              floorId,
              pageIndex,
              pageKey,
              tileKey: spec.key,
              err,
              oldContentVisible,
            });
            return;
          } finally {
            renderTasks.delete(renderTask);
          }
          if (disposed || generation !== tileRenderGenerationRef.current) {
            return;
          }

          const blob = await canvasToPngBlob(canvas);
          if (!blob) {
            console.warn("[pdf:high-fidelity-tile:failed]", {
              floorId,
              pageIndex,
              pageKey,
              tileKey: spec.key,
              err: "canvas-to-blob-failed",
              oldContentVisible,
            });
            return;
          }
          const objectUrl = URL.createObjectURL(blob);
          if (disposed || generation !== tileRenderGenerationRef.current) {
            URL.revokeObjectURL(objectUrl);
            return;
          }
          const nextTile: HighFidelityTile = {
            key: spec.key,
            left: tileScreenLeft,
            top: tileScreenTop,
            width: tileScreenWidth,
            height: tileScreenHeight,
            displayedScale,
            rasterScale: tileRasterScale,
            bitmapWidth,
            bitmapHeight,
            objectUrl,
          };
          updateHighFidelityTiles((prev) => [
            ...prev.filter(
              (tile) => plannedTileKeys.has(tile.key) && tile.key !== nextTile.key,
            ),
            nextTile,
          ]);
          recordViewerPerfEvent("pdf-fidelity", {
            stage: "tile-complete",
            floorId,
            pageIndex,
            pageKey,
            tileKey: spec.key,
            percentZoom: Math.round(displayedScale * 100),
            displayedScale: roundMetric(displayedScale),
            fullPageRasterScale: roundMetric(safeRasterScale),
            tileRasterScale: roundMetric(tileRasterScale),
            qualityRatio: roundMetric(
              displayedScale > 0 ? tileRasterScale / displayedScale : 1,
            ),
            qualityLabel: qualityLabel(
              displayedScale > 0 ? tileRasterScale / displayedScale : 1,
            ),
            bitmapWidth,
            bitmapHeight,
            renderMs: Math.round((performance.now() - startedAt) * 10) / 10,
          });
          if (ENABLE_PDF_DEBUG_LOGS) {
            console.log("[pdf:high-fidelity-tile:complete]", {
              floorId,
              pageIndex,
              pageKey,
              tileKey: spec.key,
              displayedScale,
              fullPageRasterScale: safeRasterScale,
              tileRasterScale,
              oversample: HIGH_FIDELITY_TILE_OVERSAMPLE,
              bitmapWidth,
              bitmapHeight,
              renderMs: Math.round((performance.now() - startedAt) * 10) / 10,
              oldContentStayedVisible: oldContentVisible,
            });
          }
        });
        queuedRenders.add(queuedRender);
      }
    }

    window.addEventListener(VIEWER_INTERACTION_EVENT, onViewerInteraction);
    scheduleTileRender(HIGH_FIDELITY_TILE_DEBOUNCE_MS);

    return () => {
      disposed = true;
      if (debounceTimer !== null) window.clearTimeout(debounceTimer);
      window.removeEventListener(VIEWER_INTERACTION_EVENT, onViewerInteraction);
      clearQueuedTileWork("tile-effect-cleanup");
    };
  }, [
    baseScale,
    floorId,
    naturalSize,
    originalSize,
    pageIndex,
    pageKey,
    safeRasterScale,
    fullPageSharpRasterScale,
    isPageNearViewport,
    shouldRender,
    settledRasterScale,
    cheapPageRasterScale,
    userScale,
    updateHighFidelityTiles,
  ]);

  useEffect(() => {
    if (
      !shouldRender ||
      (!isPageNearViewport && baseScale <= INITIAL_BASE_SCALE + SCALE_EPSILON) ||
      !originalSize ||
      !naturalSize
    ) {
      return;
    }
    if (fullPageSharpRasterScale <= settledRasterScale + SCALE_EPSILON) return;

    let disposed = false;
    let renderTask: ReturnType<PdfPageWithAnnotations["render"]> | null = null;
    let queuedRender: ReturnType<typeof enqueuePdfRender> | null = null;
    let budgetTimer: number | null = null;
    let timedOut = false;
    const generation = ++fullPageRenderGenerationRef.current;
    const targetRasterScale = fullPageSharpRasterScale;
    const targetDpr = dpr;
    const naturalWidth = naturalSize.width;
    const naturalHeight = naturalSize.height;
    const bitmapWidth = Math.ceil(naturalWidth * targetRasterScale * targetDpr);
    const bitmapHeight = Math.ceil(naturalHeight * targetRasterScale * targetDpr);
    const bitmapPixels = bitmapWidth * bitmapHeight;
    const startedAt = performance.now();
    const oldContentVisible = Boolean(
      pageShellRef.current?.querySelector("canvas, [data-pdf-sharp-page-bitmap]"),
    );

    const skipReason =
      bitmapPixels > MAX_FULL_PAGE_SHARP_BITMAP_PIXELS
        ? "full-page-render-too-large"
        : null;

    if (skipReason) {
      if (ENABLE_PDF_DEBUG_LOGS) {
        console.log("[pdf:sharp-render-skipped]", {
          floorId,
          pageIndex,
          pageKey,
          targetRasterScale,
          dpr: targetDpr,
          bitmapWidth,
          bitmapHeight,
          bitmapPixels,
          maxBitmapPixels: MAX_FULL_PAGE_SHARP_BITMAP_PIXELS,
          reason: skipReason,
          oldContentVisible,
        });
      }
      return;
    }

    if (ENABLE_PDF_DEBUG_LOGS) {
      console.log("[pdf:sharp-render-start]", {
        floorId,
        pageIndex,
        pageKey,
        fromRasterScale: settledRasterScale,
        targetRasterScale,
        dpr: targetDpr,
        oldContentVisible,
      });
    }

    async function renderSharpPage() {
      const page = pdfPageRef.current;
      if (!page || disposed) return;

      const canvas = document.createElement("canvas");
      canvas.width = bitmapWidth;
      canvas.height = bitmapHeight;
      const ctx = canvas.getContext("2d", { alpha: false });
      if (!ctx) return;
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, bitmapWidth, bitmapHeight);

      budgetTimer = window.setTimeout(() => {
        timedOut = true;
        try {
          renderTask?.cancel();
        } catch {
          // Ignore timeout cancellation.
        }
        if (ENABLE_PDF_DEBUG_LOGS) {
          console.log("[pdf:sharp-render-timeout]", {
            floorId,
            pageIndex,
            pageKey,
            targetRasterScale,
            dpr: targetDpr,
            budgetMs: FULL_PAGE_RENDER_SLOW_MS,
            oldContentVisible,
          });
        }
      }, FULL_PAGE_RENDER_SLOW_MS);

      renderTask = page.render({
        canvasContext: ctx,
        viewport: page.getViewport({
          scale: targetRasterScale * PDF_DPI_FACTOR,
        }),
        transform: targetDpr === 1 ? undefined : [targetDpr, 0, 0, targetDpr, 0, 0],
      });

      try {
        await renderTask.promise;
      } catch (err) {
        if (budgetTimer !== null) window.clearTimeout(budgetTimer);
        if (timedOut || disposed || generation !== fullPageRenderGenerationRef.current) {
          console.log("[pdf:render-stale]", {
            kind: "full-page",
            floorId,
            pageIndex,
            pageKey,
            timedOut,
            canceled: true,
          });
          return;
        }
        console.warn("[pdf:sharp-render-failed]", {
          floorId,
          pageIndex,
          pageKey,
          targetRasterScale,
          dpr: targetDpr,
          err,
          oldContentVisible,
        });
        return;
      }
      if (budgetTimer !== null) window.clearTimeout(budgetTimer);
      if (
        disposed ||
        timedOut ||
        generation !== fullPageRenderGenerationRef.current
      ) {
        console.log("[pdf:render-stale]", {
          kind: "full-page",
          floorId,
          pageIndex,
          pageKey,
          timedOut,
          canceled: true,
        });
        return;
      }

      const renderMs = Math.round((performance.now() - startedAt) * 10) / 10;
      const blob = await canvasToPngBlob(canvas);
      if (!blob) {
        console.warn("[pdf:sharp-render-failed]", {
          floorId,
          pageIndex,
          pageKey,
          targetRasterScale,
          dpr: targetDpr,
          err: "canvas-to-blob-failed",
          oldContentVisible,
        });
        return;
      }
      const objectUrl = URL.createObjectURL(blob);
      if (
        disposed ||
        timedOut ||
        generation !== fullPageRenderGenerationRef.current
      ) {
        URL.revokeObjectURL(objectUrl);
        return;
      }

      const nextBitmap: SharpPageBitmap = {
        rasterScale: targetRasterScale,
        dpr: targetDpr,
        bitmapWidth,
        bitmapHeight,
        objectUrl,
      };
      const pageEl = pageShellRef.current;
      const displayedScale =
        pageEl && naturalWidth > 0
          ? pageEl.getBoundingClientRect().width / naturalWidth
          : baseScale;
      const bestRasterScale = Math.max(targetRasterScale, cheapPageRasterScale);
      const qualityRatio =
        displayedScale > 0 ? bestRasterScale / displayedScale : 1;
      recordViewerPerfEvent("pdf-fidelity", {
        stage: "full-page-complete",
        floorId,
        pageIndex,
        pageKey,
        percentZoom: Math.round(displayedScale * 100),
        displayedScale: roundMetric(displayedScale),
        bestRasterScale: roundMetric(bestRasterScale),
        targetRasterScale: roundMetric(targetRasterScale),
        dpr: targetDpr,
        qualityRatio: roundMetric(qualityRatio),
        qualityLabel: qualityLabel(qualityRatio),
        bitmapWidth,
        bitmapHeight,
        renderMs,
      });

      if (ENABLE_PDF_DEBUG_LOGS) {
        console.log("[pdf:sharp-render-complete]", {
          floorId,
          pageIndex,
          pageKey,
          targetRasterScale,
          dpr: targetDpr,
          bitmapWidth,
          bitmapHeight,
          renderMs,
          slow: renderMs > FULL_PAGE_RENDER_SLOW_MS,
          oldContentVisible,
        });
        console.log("[pdf:sharp-swap-start]", {
          floorId,
          pageIndex,
          pageKey,
          fromRasterScale: settledRasterScale,
          targetRasterScale,
          oldContentVisible,
        });
      }

      swapOldContentVisibleRef.current = oldContentVisible;
      setSharpPageBitmap(nextBitmap);
      if (ENABLE_PDF_DEBUG_LOGS) {
        console.log("[pdf:sharp-swap-complete]", {
          floorId,
          pageIndex,
          pageKey,
          rasterScale: targetRasterScale,
          dpr: targetDpr,
          oldContentStayedVisible: oldContentVisible,
          visibleReactPdfRasterScale: cheapPageRasterScale,
        });
      }
    }

    queuedRender = enqueuePdfRender(`full-page:${pageKey}`, renderSharpPage);

    return () => {
      disposed = true;
      if (budgetTimer !== null) window.clearTimeout(budgetTimer);
      queuedRender?.cancel("full-page-effect-cleanup");
      try {
        renderTask?.cancel();
      } catch {
        // Ignore stale full-page render cancellation.
      }
    };
  }, [
    dpr,
    floorId,
    naturalSize,
    originalSize,
    pageIndex,
    pageKey,
    safeRasterScale,
    fullPageSharpRasterScale,
    isPageNearViewport,
    shouldRender,
    baseScale,
    settledRasterScale,
    cheapPageRasterScale,
  ]);

  useEffect(() => {
    return () => {
      tileRenderGenerationRef.current += 1;
      fullPageRenderGenerationRef.current += 1;
    };
  }, []);

  useEffect(() => {
    if (!shouldRender) return;
    if (!ENABLE_PDF_DEBUG_LOGS) return;
    renderStartedAtRef.current = performance.now();
    console.log("[pdf:page-render-start]", {
      floorId,
      pageIndex,
      pageKey,
      baseScale,
      rasterScale: cheapPageRasterScale,
      targetRasterScale: safeRasterScale,
      dpr: effectiveVisibleDpr,
      targetDpr: dpr,
      oldContentVisible: Boolean(
        pageShellRef.current?.querySelector("canvas, [data-pdf-sharp-page-bitmap]"),
      ),
    });
  }, [
    shouldRender,
    baseScale,
    dpr,
    floorId,
    pageIndex,
    pageKey,
    safeRasterScale,
    cheapPageRasterScale,
    effectiveVisibleDpr,
  ]);

  return (
    <div
      ref={pageShellRef}
      id={`pdf-page-${pageIndex}`}
      data-page-index={pageIndex}
      data-user-scale={roundMetric(userScale)}
      data-base-scale={roundMetric(baseScale)}
      data-settled-raster-scale={roundMetric(settledRasterScale)}
      // Plan 02-16 FIX 2 — `data-page-key` matches FloorRail's key shape
      // (`${floorId}:${pageIndex}`, see floor-rail.tsx:45). The cursor-
      // anchor logic in walkthrough-viewer.tsx queries [data-page-key] to
      // find which page is under the cursor and read its offsetLeft/Top
      // for page-relative anchor math.
      data-page-key={pageKey}
      // Plan 02-16 FIX 1: `mx-auto` horizontally centers each pageWrapper
      // inside the canvas scroll column. Before Plan 02-16 the pageWrapper
      // was left-aligned (default), so as `userScale` grew the page widened
      // and its visual center shifted RIGHT relative to the column center —
      // the user perceived "right-drift on extreme zoom" because their eye
      // tracks the page, not the column. With explicit `width: outerWidth`
      // and `mx-auto`, pageWrappers narrower than the column sit centered;
      // wider than the column they collapse to `margin-left: 0` (so
      // horizontal scroll still works at extreme zoom).
      className="relative bg-white shadow-lg mx-auto"
      style={{
        width: outerWidth,
        height: outerHeight,
        position: "relative",
        overflow: "hidden",
      }}
    >
      <div
        style={{
          width: renderWidth,
          height: renderHeight,
          position: "absolute",
          top: 0,
          left: 0,
          transform: `scale(${ratio})`,
          transformOrigin: "top left",
          // Plan 02-19 — hint the browser to keep this on its own GPU
          // compositor layer. With the parent zoom-layer (walkthrough-
          // viewer.tsx) already on a compositor layer for interactive zoom,
          // this lets the BASE_SCALE ratio transform compose without forcing
          // a paint on each settle commit.
          willChange: "transform",
        }}
      >
        {shouldRender ? (
        <Page
          pageNumber={pageIndex + 1}
          // Plan 02-27 — multiply by PDF_DPI_FACTOR so the rasterized
          // bitmap matches the inflated CSS box.
          // Plan 02-28 — substitute `safeRasterScale` for `baseScale`
          // so the bitmap dim (`originalW * safeRasterScale *
          // PDF_DPI_FACTOR * dpr`) never exceeds Chrome's 16384 px
          // canvas limit. When no cap applies, `safeRasterScale ===
          // baseScale` and behavior is identical to Plan 02-27. When
          // it caps, `renderWidth/Height` and `ratio` (above) are
          // ALSO computed from `safeRasterScale`, so the bitmap lands
          // 1:1 inside its inner CSS box and the outer CSS-transform
          // upscales it to fill the user-intended zoom box.
          scale={cheapPageRasterScale * PDF_DPI_FACTOR}
          renderTextLayer={false}
          renderAnnotationLayer={false}
          // Plan 02-28 — surface any future canvas-allocation or
          // rasterization failures to the dev console. With
          // `safeRasterScale` clamping the bitmap to ≤ 15000 px the
          // hard Chrome limit shouldn't trigger anymore, but logging
          // here means the next regression (e.g. a PDF.js update
          // changing canvas allocation, or an exotic page size) is
          // immediately visible instead of silently blanking.
          onRenderError={(err) =>
            console.error("[zoom:render-error]", {
              floorId,
              pageIndex,
              pageKey,
              rasterScale: cheapPageRasterScale,
              targetRasterScale: safeRasterScale,
              dpr: effectiveVisibleDpr,
              targetDpr: dpr,
              err,
            })
          }
          // Plan 02-25 — cap DPR so very-high-DPI displays don't push
          // bitmap dims to `naturalW × baseScale × 3+`. SSR-safe via
          // `typeof window` check. react-pdf multiplies scale × DPR; we
          // pass `min(window.DPR, MAX)` so the rasterized canvas stays
          // ≤ `naturalW × baseScale × MAX`. Plan 02-15 / 02-24 baseScale
          // already provides high-fidelity zoom, so capping DPR at 2 is
          // visually indistinguishable from uncapped on text and shapes.
          // Plan 02-30 — DPR is now ADAPTIVE (computed above). Must
          // pass the same `dpr` value the cap math used so PDF.js
          // rasterizes at the matching pixel count. At baseScale ≥ 7
          // this drops to 1 so MAX_SCALE = 14 stays sub-16384 px.
          devicePixelRatio={dpr}
          loading={
            // Inner wrapper has `transform: scale(ratio)` — anything
            // rendered inside (including this shimmer) is CSS-scaled by the
            // same factor as the bitmap will be. So the shimmer renders at
            // the BITMAP dims (renderW × renderH); after parent transform
            // it visually fills the outer wrapper's userScale × natural box.
            naturalSize ? (
              <div
                data-pdf-retained-loading
                style={{ width: renderWidth, height: renderHeight }}
              />
            ) : (
              <PageShimmer
                width={renderWidth}
                height={renderHeight}
              />
            )
          }
          onRenderSuccess={() => {
            const startedAt = renderStartedAtRef.current;
            if (ENABLE_PDF_DEBUG_LOGS) {
              console.log("[pdf:page-render-success]", {
                floorId,
                pageIndex,
                pageKey,
                baseScale,
                rasterScale: cheapPageRasterScale,
                targetRasterScale: safeRasterScale,
                dpr,
                targetDpr: dpr,
                renderMs:
                  startedAt === null
                    ? null
                    : Math.round((performance.now() - startedAt) * 10) / 10,
              });
            }
          }}
          onLoadSuccess={(p) => {
            const pageProxy = p as unknown as PdfPageWithAnnotations;
            pdfPageRef.current = pageProxy;
            // Plan 02-27 — telemetry: confirm the DPI calibration is
            // applied. Logs once on the first page mount; subsequent
            // pages skip the log because `naturalSize` already lives.
            if (
              ENABLE_PDF_DEBUG_LOGS &&
              naturalSize === null
            ) {
              console.log("[zoom:dpi]", { PDF_DPI_FACTOR });
            }
            setNaturalSize((prev) =>
              prev ?? {
                // Plan 02-27 — inflate 72-DPI logical dims to 96-DPI
                // CSS pixels. All viewer-side math (pan bounds,
                // cursor anchor, fit-page, settle re-rasterize)
                // consumes these CSS-pixel sizes and adapts
                // automatically. See PDF_DPI_FACTOR doc-comment for
                // background.
                width: p.originalWidth * PDF_DPI_FACTOR,
                height: p.originalHeight * PDF_DPI_FACTOR,
              },
            );
            // Plan 02-28 — store raw 72-DPI dims for the
            // rasterization-cap math. Set once; subsequent
            // onLoadSuccess calls (e.g. on scale prop change) keep
            // the original since `pageProxy.originalWidth/Height` is
            // scale-invariant by definition.
            setOriginalSize((prev) =>
              prev ?? {
                width: p.originalWidth,
                height: p.originalHeight,
              },
            );
            if (ENABLE_IMPORTED_PDF_ANNOTATION_OVERLAY) {
              void loadPdfAnnotations(pageProxy);
            }
          }}
        />
        ) : naturalSize ? (
          <div
            data-pdf-retained-loading
            style={{ width: renderWidth, height: renderHeight }}
          />
        ) : (
          <PageShimmer width={renderWidth} height={renderHeight} />
        )}
      </div>
      {sharpPageBitmap ? (
        <img
          data-pdf-sharp-page-bitmap
          data-raster-scale={sharpPageBitmap.rasterScale}
          data-dpr={sharpPageBitmap.dpr}
          data-bitmap-width={sharpPageBitmap.bitmapWidth}
          data-bitmap-height={sharpPageBitmap.bitmapHeight}
          alt=""
          aria-hidden="true"
          src={sharpPageBitmap.objectUrl}
          style={{
            position: "absolute",
            inset: 0,
            width: outerWidth,
            height: outerHeight,
            zIndex: 2,
            pointerEvents: "none",
          }}
        />
      ) : null}
      {highFidelityTiles.map((highFidelityTile) => (
        <img
          key={highFidelityTile.key}
          data-pdf-high-fidelity-tile
          data-displayed-scale={highFidelityTile.displayedScale}
          data-raster-scale={highFidelityTile.rasterScale}
          data-full-page-raster-scale={safeRasterScale}
          data-bitmap-width={highFidelityTile.bitmapWidth}
          data-bitmap-height={highFidelityTile.bitmapHeight}
          alt=""
          aria-hidden="true"
          src={highFidelityTile.objectUrl}
          style={{
            position: "absolute",
            left: highFidelityTile.left,
            top: highFidelityTile.top,
            width: highFidelityTile.width,
            height: highFidelityTile.height,
            zIndex: 3,
            pointerEvents: "none",
          }}
        />
      ))}
      {isPageNearViewport ? (
        <>
          {ENABLE_IMPORTED_PDF_ANNOTATION_OVERLAY ? (
            <PdfImportedAnnotationOverlay
              width={outerWidth}
              height={outerHeight}
              userScale={userScale}
              pageKey={pageKey}
              activeTool={activeTool}
              annotations={pdfAnnotations}
              selectedAnnotationId={selectedPdfAnnotationId}
              onSelect={setSelectedPdfAnnotationId}
              onAnnotationsChange={setPdfAnnotations}
            />
          ) : null}
          <SearchHighlightOverlay
            width={outerWidth}
            height={outerHeight}
            userScale={userScale}
            highlights={searchResults}
            activeSearchResultId={activeSearchResultId}
          />
        </>
      ) : null}
    </div>
  );
}

const MemoBaseScalePage = memo(BaseScalePage);

type ImportedAnnotationDragMode =
  | "move"
  | "resize-n"
  | "resize-ne"
  | "resize-e"
  | "resize-se"
  | "resize-s"
  | "resize-sw"
  | "resize-w"
  | "resize-nw"
  | "rotate";

function PdfImportedAnnotationOverlay({
  width,
  height,
  userScale,
  pageKey,
  activeTool,
  annotations,
  selectedAnnotationId,
  onSelect,
  onAnnotationsChange,
}: {
  width: number;
  height: number;
  userScale: number;
  pageKey: string;
  activeTool: ToolId;
  annotations: PdfImportedAnnotation[];
  selectedAnnotationId: string | null;
  onSelect: (id: string | null) => void;
  onAnnotationsChange: (annotations: PdfImportedAnnotation[]) => void;
}) {
  const layerRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    id: string;
    mode: ImportedAnnotationDragMode;
    pointerId: number;
    startX: number;
    startY: number;
    startAngle: number;
    startAnnotation: PdfImportedAnnotation;
  } | null>(null);
  const suppressNextLayerClickRef = useRef(false);

  const interactive = activeTool === "select";
  const selectedAnnotation =
    annotations.find((annotation) => annotation.id === selectedAnnotationId) ??
    null;

  useEffect(() => {
    if (!interactive) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      onSelect(null);
      window.dispatchEvent(
        new CustomEvent("walkthrough.pdfAnnotations.selection.changed", {
          detail: { annotationIds: [] },
        }),
      );
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [interactive, onSelect]);

  if (!width || !height || annotations.length === 0) return null;

  function localDelta(e: ReactPointerEvent<HTMLElement>) {
    const rect = layerRef.current?.getBoundingClientRect();
    const scaleX = rect && width > 0 ? rect.width / width : 1;
    const scaleY = rect && height > 0 ? rect.height / height : 1;
    const drag = dragRef.current;
    return {
      dx: (e.clientX - (drag?.startX ?? e.clientX)) / scaleX,
      dy: (e.clientY - (drag?.startY ?? e.clientY)) / scaleY,
    };
  }

  function localPoint(e: ReactPointerEvent<HTMLElement>) {
    const rect = layerRef.current?.getBoundingClientRect();
    const scaleX = rect && width > 0 ? rect.width / width : 1;
    const scaleY = rect && height > 0 ? rect.height / height : 1;
    return {
      x: rect ? (e.clientX - rect.left) / scaleX : e.clientX,
      y: rect ? (e.clientY - rect.top) / scaleY : e.clientY,
    };
  }

  function angleForPoint(
    point: { x: number; y: number },
    annotation: PdfImportedAnnotation,
  ) {
    const centerX = annotation.left + annotation.width / 2;
    const centerY = annotation.top + annotation.height / 2;
    return (Math.atan2(point.y - centerY, point.x - centerX) * 180) / Math.PI;
  }

  function updateAnnotation(
    id: string,
    updater: (annotation: PdfImportedAnnotation) => PdfImportedAnnotation,
  ) {
    onAnnotationsChange(
      annotations.map((annotation) =>
        annotation.id === id ? updater(annotation) : annotation,
      ),
    );
  }

  function startDrag(
    e: ReactPointerEvent<HTMLButtonElement>,
    annotation: PdfImportedAnnotation,
    mode: ImportedAnnotationDragMode,
  ) {
    if (!interactive) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    const startPoint = localPoint(e);
    dragRef.current = {
      id: annotation.id,
      mode,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startAngle: angleForPoint(startPoint, annotation),
      startAnnotation: annotation,
    };
    onSelect(annotation.id);
  }

  function moveDrag(e: ReactPointerEvent<HTMLButtonElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    suppressNextLayerClickRef.current = true;
    if (drag.mode === "rotate") {
      const point = localPoint(e);
      const nextAngle =
        drag.startAnnotation.rotation +
        angleForPoint(point, drag.startAnnotation) -
        drag.startAngle;
      updateAnnotation(drag.id, (annotation) => ({
        ...annotation,
        rotation: Math.round(nextAngle * 10) / 10,
      }));
      return;
    }
    const { dx, dy } = localDelta(e);
    updateAnnotation(drag.id, (annotation) => {
      if (drag.mode === "move") {
        return {
          ...annotation,
          left: Math.max(
            0,
            Math.min(width - annotation.width, drag.startAnnotation.left + dx),
          ),
          top: Math.max(
            0,
            Math.min(height - annotation.height, drag.startAnnotation.top + dy),
          ),
        };
      }
      const startsWest =
        drag.mode === "resize-w" ||
        drag.mode === "resize-nw" ||
        drag.mode === "resize-sw";
      const startsNorth =
        drag.mode === "resize-n" ||
        drag.mode === "resize-ne" ||
        drag.mode === "resize-nw";
      const changesEast =
        drag.mode === "resize-e" ||
        drag.mode === "resize-ne" ||
        drag.mode === "resize-se";
      const changesSouth =
        drag.mode === "resize-s" ||
        drag.mode === "resize-se" ||
        drag.mode === "resize-sw";
      const nextLeft = startsWest
        ? Math.max(
            0,
            Math.min(
              drag.startAnnotation.left + drag.startAnnotation.width - MIN_IMPORTED_ANNOTATION_SIZE,
              drag.startAnnotation.left + dx,
            ),
          )
        : drag.startAnnotation.left;
      const nextTop = startsNorth
        ? Math.max(
            0,
            Math.min(
              drag.startAnnotation.top + drag.startAnnotation.height - MIN_IMPORTED_ANNOTATION_SIZE,
              drag.startAnnotation.top + dy,
            ),
          )
        : drag.startAnnotation.top;
      const east = changesEast
        ? Math.min(width, drag.startAnnotation.left + drag.startAnnotation.width + dx)
        : drag.startAnnotation.left + drag.startAnnotation.width;
      const south = changesSouth
        ? Math.min(height, drag.startAnnotation.top + drag.startAnnotation.height + dy)
        : drag.startAnnotation.top + drag.startAnnotation.height;
      return {
        ...annotation,
        left: nextLeft,
        top: nextTop,
        width: Math.max(MIN_IMPORTED_ANNOTATION_SIZE, east - nextLeft),
        height: Math.max(MIN_IMPORTED_ANNOTATION_SIZE, south - nextTop),
      };
    });
  }

  function stopDrag(e: ReactPointerEvent<HTMLButtonElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    e.stopPropagation();
    dragRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Pointer capture may already be gone if the browser canceled the drag.
    }
  }

  const selectedBox = selectedAnnotation
    ? {
        left: Math.max(selectedAnnotation.left * userScale, 0),
        top: Math.max(selectedAnnotation.top * userScale, 0),
        width: Math.max(selectedAnnotation.width * userScale, 4),
        height: Math.max(selectedAnnotation.height * userScale, 4),
      }
    : null;

  const selectionHandles: Array<{
    mode: Exclude<ImportedAnnotationDragMode, "move" | "rotate">;
    cursor: string;
    style: CSSProperties;
  }> = [
    {
      mode: "resize-nw",
      cursor: "nwse-resize",
      style: { left: 0, top: 0, transform: "translate(-50%, -50%)" },
    },
    {
      mode: "resize-n",
      cursor: "ns-resize",
      style: { left: "50%", top: 0, transform: "translate(-50%, -50%)" },
    },
    {
      mode: "resize-ne",
      cursor: "nesw-resize",
      style: { right: 0, top: 0, transform: "translate(50%, -50%)" },
    },
    {
      mode: "resize-e",
      cursor: "ew-resize",
      style: { right: 0, top: "50%", transform: "translate(50%, -50%)" },
    },
    {
      mode: "resize-se",
      cursor: "nwse-resize",
      style: { right: 0, bottom: 0, transform: "translate(50%, 50%)" },
    },
    {
      mode: "resize-s",
      cursor: "ns-resize",
      style: { left: "50%", bottom: 0, transform: "translate(-50%, 50%)" },
    },
    {
      mode: "resize-sw",
      cursor: "nesw-resize",
      style: { left: 0, bottom: 0, transform: "translate(-50%, 50%)" },
    },
    {
      mode: "resize-w",
      cursor: "ew-resize",
      style: { left: 0, top: "50%", transform: "translate(-50%, -50%)" },
    },
  ];

  return (
    <div
      ref={layerRef}
      data-pdf-imported-annotation-layer
      data-pdf-imported-annotation-count={annotations.length}
      style={{
        position: "absolute",
        top: 0,
        left: 0,
        width,
        height,
        pointerEvents: interactive ? "auto" : "none",
        zIndex: 60,
        overflow: "hidden",
        contain: "layout style paint",
      }}
      onClick={
        interactive
          ? (e) => {
              if (suppressNextLayerClickRef.current) {
                suppressNextLayerClickRef.current = false;
                e.stopPropagation();
                return;
              }
              onSelect(null);
              window.dispatchEvent(
                new CustomEvent("walkthrough.pdfAnnotations.selection.changed", {
                  detail: { annotationIds: [] },
                }),
              );
            }
          : undefined
      }
    >
      {annotations.map((annotation) => {
        const selected = selectedAnnotationId === annotation.id;
        const support = importedAnnotationEditSupport(annotation.subtype);
        const annotationLeft = Math.max(annotation.left * userScale, 0);
        const annotationTop = Math.max(annotation.top * userScale, 0);
        const annotationWidth = Math.max(annotation.width * userScale, 4);
        const annotationHeight = Math.max(annotation.height * userScale, 4);
        return (
          <div
            key={annotation.id}
            style={{
              position: "absolute",
              left: annotationLeft,
              top: annotationTop,
              width: annotationWidth,
              height: annotationHeight,
              transform: `rotate(${annotation.rotation}deg)`,
              transformOrigin: "50% 50%",
              pointerEvents: "none",
            }}
          >
            {annotation.subtype.toLowerCase() === "ink" && annotation.inkPaths ? (
              <svg
                data-pdf-imported-annotation-visual
                viewBox={`0 0 ${annotation.width} ${annotation.height}`}
                preserveAspectRatio="none"
                style={{
                  position: "absolute",
                  inset: 0,
                  width: "100%",
                  height: "100%",
                  overflow: "visible",
                  pointerEvents: "none",
                }}
              >
                {annotation.inkPaths.map((path, index) => (
                  <polyline
                    key={index}
                    points={path.map((point) => `${point.x},${point.y}`).join(" ")}
                    fill="none"
                    stroke={annotation.metadata.color ?? "#111827"}
                    strokeWidth={Math.max(annotation.metadata.borderWidth ?? 2, 1)}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    vectorEffect="non-scaling-stroke"
                  />
                ))}
              </svg>
            ) : null}
            <button
              type="button"
              data-pdf-imported-annotation-id={annotation.id}
              data-pdf-imported-annotation-subtype={annotation.subtype}
              data-pdf-imported-annotation-selected={selected ? "true" : "false"}
              data-pdf-imported-annotation-editable-text={
                support.canEditText ? "true" : "false"
              }
              aria-label={`Select imported PDF annotation: ${annotation.label}`}
              title={annotation.label}
              style={{
                position: "absolute",
                inset: 0,
                width: "100%",
                height: "100%",
                padding: 0,
                border: "0",
                background: "transparent",
                boxSizing: "border-box",
                cursor: interactive ? "move" : "default",
                opacity: 1,
                pointerEvents: interactive ? "auto" : "none",
                touchAction: "none",
              }}
              onPointerDown={(e) => startDrag(e, annotation, "move")}
              onPointerMove={moveDrag}
              onPointerUp={stopDrag}
              onPointerCancel={stopDrag}
              onClick={(e) => {
                e.stopPropagation();
                onSelect(annotation.id);
                window.dispatchEvent(
                  new CustomEvent("walkthrough.pdfAnnotations.selection.changed", {
                    detail: {
                      annotationIds: [annotation.id],
                      pageKey,
                      subtype: annotation.subtype,
                    },
                  }),
                );
                console.log("[pdf:annotation:selected]", {
                  annotationId: annotation.id,
                  pageKey,
                  subtype: annotation.subtype,
                });
              }}
            />
          </div>
        );
      })}
      {selectedAnnotation && selectedBox && interactive ? (
        <div
          data-pdf-imported-annotation-selection-box
          style={{
            position: "absolute",
            left: selectedBox.left,
            top: selectedBox.top,
            width: selectedBox.width,
            height: selectedBox.height,
            border: "1.5px dashed rgba(59, 130, 246, 0.95)",
            background: "transparent",
            boxSizing: "border-box",
            pointerEvents: "auto",
            zIndex: 2,
            transform: `rotate(${selectedAnnotation.rotation}deg)`,
            transformOrigin: "50% 50%",
          }}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
        >
          {selectionHandles.map((handle) => (
            <button
              key={handle.mode}
              type="button"
              aria-label={`Resize imported PDF annotation ${handle.mode}`}
              data-pdf-imported-annotation-handle={handle.mode}
              style={{
                position: "absolute",
                width: IMPORTED_ANNOTATION_HANDLE_SIZE,
                height: IMPORTED_ANNOTATION_HANDLE_SIZE,
                borderRadius: 999,
                border: "1.5px solid rgba(59, 130, 246, 0.95)",
                background: "#ffffff",
                boxShadow: "0 1px 3px rgba(15, 23, 42, 0.22)",
                cursor: handle.cursor,
                pointerEvents: "auto",
                touchAction: "none",
                ...handle.style,
              }}
              onPointerDown={(e) => startDrag(e, selectedAnnotation, handle.mode)}
              onPointerMove={moveDrag}
              onPointerUp={stopDrag}
              onPointerCancel={stopDrag}
            />
          ))}
          <div
            aria-hidden="true"
            data-pdf-imported-annotation-rotation-stem
            style={{
              position: "absolute",
              left: "50%",
              bottom: -24,
              width: 1,
              height: 18,
              background: "rgba(59, 130, 246, 0.95)",
              transform: "translateX(-50%)",
            }}
          />
          <button
            type="button"
            aria-label="Rotate imported PDF annotation"
            data-pdf-imported-annotation-rotation-handle
            title="Rotate imported PDF annotation"
            style={{
              position: "absolute",
              left: "50%",
              bottom: -34,
              width: 14,
              height: 14,
              borderRadius: 999,
              border: "1.5px solid rgba(59, 130, 246, 0.95)",
              background: "#ffffff",
              boxShadow: "0 1px 3px rgba(15, 23, 42, 0.22)",
              cursor: "grab",
              pointerEvents: "auto",
              touchAction: "none",
              transform: "translateX(-50%)",
            }}
            onPointerDown={(e) => startDrag(e, selectedAnnotation, "rotate")}
            onPointerMove={moveDrag}
            onPointerUp={stopDrag}
            onPointerCancel={stopDrag}
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      ) : null}
    </div>
  );
}

function SearchHighlightOverlay({
  width,
  height,
  userScale,
  highlights,
  activeSearchResultId,
}: {
  width: number;
  height: number;
  userScale: number;
  highlights: RailSearchResult[];
  activeSearchResultId: string | null;
}) {
  if (!width || !height || highlights.length === 0) return null;

  return (
    <div
      data-search-highlight-layer
      style={{
        position: "absolute",
        top: 0,
        left: 0,
        width,
        height,
        pointerEvents: "none",
        zIndex: 9,
        overflow: "hidden",
        contain: "layout style paint",
      }}
    >
      {highlights.map((match) =>
        match.rectangles.map((rect, rectIndex) => {
          const isActive = match.id === activeSearchResultId;
          return (
            <div
              key={`${match.id}-${rectIndex}`}
              style={{
                position: "absolute",
                left: Math.max(rect.x * userScale, 0),
                top: Math.max(rect.y * userScale, 0),
                width: Math.max(rect.width * userScale, 2),
                height: Math.max(rect.height * userScale, 6),
                background: isActive
                  ? "rgba(255, 180, 0, 0.55)"
                  : "rgba(255, 255, 0, 0.35)",
                border: isActive
                  ? "2px solid rgba(255, 140, 0, 0.9)"
                  : "1px solid rgba(255, 255, 0, 0.5)",
                borderRadius: 2,
                boxShadow: isActive
                  ? "0 0 6px 1px rgba(255, 180, 0, 0.55)"
                  : "none",
                boxSizing: "border-box",
              }}
            />
          );
        }),
      )}
    </div>
  );
}
