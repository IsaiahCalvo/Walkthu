"use client";

import { useEffect, useMemo, useState } from "react";
import { Document, Page, pdfjs } from "react-pdf";
import "react-pdf/dist/Page/AnnotationLayer.css";
import "react-pdf/dist/Page/TextLayer.css";

// CRITICAL — set in the SAME module as <Document/> mount per react-pdf v10 docs.
// CRITICAL — public/-hosted path NOT bundler-resolved; sidesteps the Turbopack
// worker bug (https://github.com/wojtekmaj/react-pdf/issues/1856).
pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

type Props = {
  signedUrl: string;
  /**
   * Plan 02-23 — the layout scale. Post Plan 02-23 the OUTER zoom layer
   * transform in walkthrough-viewer.tsx owns all user-visible scale, so
   * AssetCanvas passes `PAGE_LAYOUT_SCALE = 1` here. This is the size of
   * each page's CSS box BEFORE the outer transform applies.
   */
  scale: number;
  /**
   * Plan 02-24 — DYNAMIC base-scale (rasterization fidelity). Replaces
   * the Plan 02-15 `BASE_SCALE = 2.0` module constant. Each PDF page
   * rasterizes its bitmap at `naturalW × naturalH × baseScale` pixels;
   * the inner wrapper applies `transform: scale(1 / baseScale)` to bring
   * the bitmap back to a `naturalW × naturalH` CSS box (so layout never
   * changes). The OUTER zoom layer in walkthrough-viewer.tsx then scales
   * everything by `s` for user-visible zoom.
   *
   * Bumping baseScale on settle (when display scale `s > committedBase`)
   * gives Drawboard-style high-fidelity zoom: the bitmap resolution
   * tracks the display zoom but the layout never moves. react-pdf re-keys
   * its canvas when `<Page scale>` changes (per Plan 02-15 comments), so
   * the next render rasterizes at the new resolution. Once per settle.
   */
  baseScale: number;
  onPagesLoaded: (pageCount: number) => void;
  // Plan 02-16 FIX 2 — threaded down so each pageWrapper carries
  // `data-page-key="${floorId}:${pageIndex}"` matching the FloorRail key
  // shape (floor-rail.tsx:45). Plan 02-19 keeps the marker because future
  // page-aware features (active-page indicator, jump-to-page) still query it.
  floorId: string;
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
// 2 keeps the bitmap ≤ `naturalW × 8` even at MAX_SCALE=4. On Retina
// (DPR=2) and most Windows displays (DPR=1.5–2) this is a no-op.
const MAX_PDF_DEVICE_PIXEL_RATIO = 2;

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
  baseScale,
  onPagesLoaded,
  floorId,
}: Props) {
  const [pages, setPages] = useState<number | null>(null);
  const [error, setError] = useState<Error | null>(null);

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
                baseScale={baseScale}
                floorId={floorId}
              />
            ))
          : null}
      </Document>
    </div>
  );
}

// Plan 02-15 / 02-24 — Render <Page> at `baseScale` (Drawboard pattern);
// CSS-transform a per-page wrapper to bring the bitmap back to a natural-
// size CSS box. The OUTER zoom layer in walkthrough-viewer.tsx then scales
// everything by the user-visible scale `s`.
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
// Plan 02-24 — `baseScale` is now DYNAMIC (was constant 2.0 in Plan 02-15).
// On settle (300 ms idle after the user stops zooming), walkthrough-viewer.tsx
// ratchets `baseScale` up to match the live display zoom. react-pdf re-keys
// its canvas when `<Page scale>` changes (per Plan 02-15 comments), so the
// next render rasterizes the bitmap at the new resolution. The inner-wrapper
// `ratio = 1 / baseScale` (since userScale = 1) CSS-shrinks the higher-res
// bitmap back to the natural CSS box — visible layout is identical, the
// user just sees a sharper bitmap. Drawboard does the same thing.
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
}: {
  pageIndex: number;
  userScale: number;
  baseScale: number;
  floorId: string;
}) {
  const [naturalSize, setNaturalSize] = useState<{
    width: number;
    height: number;
  } | null>(null);

  // Outer wrapper — sized at the user-visible scale. Falls back to the
  // shimmer-sized box until onLoadSuccess fires.
  const outerWidth = (naturalSize?.width ?? SHIMMER_WIDTH_PX) * userScale;
  const outerHeight = (naturalSize?.height ?? SHIMMER_HEIGHT_PX) * userScale;

  // Inner wrapper — sized to the bitmap (BASE_SCALE × natural). When
  // naturalSize hasn't landed yet we use the SHIMMER fallback so the inner
  // box has positive dims; the <Page loading=> shimmer fills it. Once
  // naturalSize lands the inner re-sizes to the real bitmap.
  const innerNaturalW = naturalSize?.width ?? SHIMMER_WIDTH_PX;
  const innerNaturalH = naturalSize?.height ?? SHIMMER_HEIGHT_PX;
  const renderWidth = innerNaturalW * baseScale;
  const renderHeight = innerNaturalH * baseScale;
  const ratio = userScale / baseScale;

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
          scale={baseScale}
          renderTextLayer={false}
          renderAnnotationLayer={false}
          // Plan 02-25 — cap DPR so very-high-DPI displays don't push
          // bitmap dims to `naturalW × baseScale × 3+`. SSR-safe via
          // `typeof window` check. react-pdf multiplies scale × DPR; we
          // pass `min(window.DPR, MAX)` so the rasterized canvas stays
          // ≤ `naturalW × baseScale × MAX`. Plan 02-15 / 02-24 baseScale
          // already provides high-fidelity zoom, so capping DPR at 2 is
          // visually indistinguishable from uncapped on text and shapes.
          devicePixelRatio={Math.min(
            typeof window !== "undefined" ? window.devicePixelRatio : 1,
            MAX_PDF_DEVICE_PIXEL_RATIO,
          )}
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
          onLoadSuccess={(p) =>
            setNaturalSize((prev) =>
              prev ?? { width: p.originalWidth, height: p.originalHeight },
            )
          }
        />
      </div>
    </div>
  );
}
