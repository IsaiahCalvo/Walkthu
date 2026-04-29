"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from "react";
import { Document, Page, pdfjs } from "react-pdf";
import "react-pdf/dist/Page/AnnotationLayer.css";
import "react-pdf/dist/Page/TextLayer.css";
import type { RailSearchResult } from "./floor-rail-model";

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
};

type Props = {
  signedUrl: string;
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
const MAX_RASTER_SCALE = 8;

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

  // Plan 02-26 — per-page rasterization fidelity. Was a single
  // `committedBaseScale` lifted to walkthrough-viewer.tsx in Plan 02-24;
  // now lives entirely inside this renderer so the settle hook can
  // update only the visible-window indices instead of every page.
  const [pageBaseScales, setPageBaseScales] = useState<Record<number, number>>({});

  // Plan 02-26 — set of currently-intersecting page indices, populated
  // by the IntersectionObserver below. Stored in a ref because settle
  // reads it imperatively (no need to re-render when the set changes;
  // the rerender that matters is the per-page setState in commitSettle).
  const visibleIndicesRef = useRef<Set<number>>(new Set());

  // Plan 02-26 — pages count mirrored into a ref so commitSettle reads
  // a fresh value without depending on React state closure timing.
  const pagesRef = useRef<number | null>(null);
  useEffect(() => {
    pagesRef.current = pages;
  }, [pages]);

  useEffect(() => {
    if (pages !== null) onPagesLoaded(pages);
  }, [pages, onPagesLoaded]);

  // Plan 02-14 — react-pdf FAQ: pass a memoized object to <Document file>
  // (or a stable string). A new object literal on each render triggers a
  // re-fetch of the PDF. We pass a string so this is already stable, but
  // memoizing future-proofs against accidental literal regressions and
  // keeps a single source of truth at the top of the component.
  // Source: node_modules/react-pdf/wiki/Frequently-Asked-Questions
  // ("React-PDF reloads itself with every render or fetches a file twice").
  const file = useMemo(() => signedUrl, [signedUrl]);

  // Plan 02-26 — IntersectionObserver wired to the viewer viewport. Each
  // BaseScalePage outer wrapper carries `data-page-index={i}`. We query
  // those nodes after pages are known, observe each one, and toggle the
  // index in `visibleIndicesRef` on entry/exit. `threshold: 0` →
  // "intersecting" means any pixel of the page wrapper is inside the
  // viewport; combined with ± 1 neighbour expansion in commitSettle this
  // gives a generous "near-visible" window without burning rasterize on
  // truly off-screen pages.
  useEffect(() => {
    if (pages === null || pages === 0) return;
    const root = viewportRef?.current ?? null;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const attr = entry.target.getAttribute("data-page-index");
          if (attr === null) continue;
          const idx = Number(attr);
          if (Number.isNaN(idx)) continue;
          if (entry.isIntersecting) visibleIndicesRef.current.add(idx);
          else visibleIndicesRef.current.delete(idx);
        }
      },
      { root, threshold: 0 },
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

    return () => observer.disconnect();
  }, [pages, floorId, viewportRef]);

  // Plan 02-26 — register/unregister the renderer's imperative handle
  // with the parent. Effect runs once on mount and once on unmount; the
  // handle's closure captures the per-page state setter and the
  // visibleIndicesRef, so every call sees fresh values without re-
  // registering on each render.
  useEffect(() => {
    if (!onReady) return;
    const handle: PdfRendererHandle = {
      commitSettle(targetScale: number) {
        const totalPages = pagesRef.current;
        if (!totalPages) return;
        // Visible indices ± 1 neighbour. If no pages are intersecting
        // yet (initial load / IO hasn't fired), fall back to {0} so the
        // first page still benefits from the settle bump.
        const visible =
          visibleIndicesRef.current.size > 0
            ? [...visibleIndicesRef.current]
            : [0];
        const targets = new Set<number>();
        for (const idx of visible) {
          targets.add(idx - 1);
          targets.add(idx);
          targets.add(idx + 1);
        }
        const inRange = [...targets].filter(
          (i) => i >= 0 && i < totalPages,
        );
        if (inRange.length === 0) return;

        setPageBaseScales((prev) => {
          let changed = false;
          const next = { ...prev };
          for (const idx of inRange) {
            const cur = next[idx] ?? INITIAL_BASE_SCALE;
            if (targetScale > cur) {
              next[idx] = targetScale;
              changed = true;
            }
          }
          if (!changed) return prev;
          if (process.env.NODE_ENV !== "production") {
            console.log("[zoom:rasterize]", {
              targetIndices: inRange,
              targetScale,
              ts: Date.now(),
            });
          }
          return next;
        });
      },
    };
    onReady(floorId, handle);
    return () => {
      onReady(floorId, null);
    };
  }, [floorId, onReady]);

  if (error) {
    return (
      <div className="rounded-md border border-[var(--destructive)] bg-[var(--destructive-bg)] px-4 py-3 text-[13px] text-[var(--text-primary)]">
        Couldn&rsquo;t load PDF{" · "}
        {error.message}
      </div>
    );
  }

  return (
    <div data-testid="pdf-renderer">
      <Document
        file={file}
        onLoadSuccess={(pdf) => setPages(pdf.numPages)}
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
              <BaseScalePage
                key={i}
                pageIndex={i}
                userScale={scale}
                baseScale={pageBaseScales[i] ?? INITIAL_BASE_SCALE}
                floorId={floorId}
                searchResults={searchResultsByPage?.[`${floorId}:${i}`] ?? []}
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
  floorId,
  searchResults,
  activeSearchResultId,
}: {
  pageIndex: number;
  userScale: number;
  baseScale: number;
  floorId: string;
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

  // Plan 02-28 — track previously logged rasterScale so the
  // `[zoom:rasterize-cap]` telemetry only fires on transitions, not
  // on every render.
  const lastLoggedRasterScaleRef = useRef<number | null>(null);

  // Plan 02-30 — track previously logged dpr so the `[zoom:dpr]`
  // telemetry only fires when the adaptive-DPR branch flips, not on
  // every render.
  const lastLoggedDprRef = useRef<number | null>(null);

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

  // Plan 02-28 — log when the cap activates (rasterScale < baseScale).
  // Only fires when the value transitions, not on every render.
  useEffect(() => {
    if (
      process.env.NODE_ENV !== "production" &&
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
      process.env.NODE_ENV !== "production" &&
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
  const renderWidth = innerNaturalW * safeRasterScale;
  const renderHeight = innerNaturalH * safeRasterScale;
  const ratio = userScale / safeRasterScale;

  return (
    <div
      id={`pdf-page-${pageIndex}`}
      data-page-index={pageIndex}
      // Plan 02-16 FIX 2 — `data-page-key` matches FloorRail's key shape
      // (`${floorId}:${pageIndex}`, see floor-rail.tsx:45). The cursor-
      // anchor logic in walkthrough-viewer.tsx queries [data-page-key] to
      // find which page is under the cursor and read its offsetLeft/Top
      // for page-relative anchor math.
      data-page-key={`${floorId}:${pageIndex}`}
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
          scale={safeRasterScale * PDF_DPI_FACTOR}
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
            console.error("[zoom:render-error]", { pageIndex, err })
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
            <PageShimmer
              width={renderWidth}
              height={renderHeight}
            />
          }
          onLoadSuccess={(p) => {
            // Plan 02-27 — telemetry: confirm the DPI calibration is
            // applied. Logs once on the first page mount; subsequent
            // pages skip the log because `naturalSize` already lives.
            if (
              process.env.NODE_ENV !== "production" &&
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
          }}
        />
      </div>
      <SearchHighlightOverlay
        width={outerWidth}
        height={outerHeight}
        userScale={userScale}
        highlights={searchResults}
        activeSearchResultId={activeSearchResultId}
      />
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
