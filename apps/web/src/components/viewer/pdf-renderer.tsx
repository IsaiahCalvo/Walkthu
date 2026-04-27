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
   * Plan 02-19 — this is the COMMITTED scale, NOT the live display scale.
   * pageWrapper width/height = `naturalW * scale` here drives layout. With
   * the Plan 02-19 zoom-layer architecture in walkthrough-viewer.tsx, this
   * scale only updates on settle (200 ms after the last wheel event) — the
   * interactive display scale is applied as a CSS transform on the parent
   * zoom layer and never reaches this prop. So this prop changes at most
   * once per "zoom session" and the pageWrappers reflow exactly once per
   * session. (The prop name stays `scale` to avoid a wide refactor across
   * AssetCanvas / ImageRenderer / HeicRenderer.)
   */
  scale: number;
  onPagesLoaded: (pageCount: number) => void;
  // Plan 02-16 FIX 2 — threaded down so each pageWrapper carries
  // `data-page-key="${floorId}:${pageIndex}"` matching the FloorRail key
  // shape (floor-rail.tsx:45). Plan 02-19 keeps the marker because future
  // page-aware features (active-page indicator, jump-to-page) still query it.
  floorId: string;
};

// Plan 02-15 — Adobe / Drawboard "render once at base scale, CSS-transform for
// user zoom" architecture. BASE_SCALE is a MODULE CONSTANT (NOT useState/prop)
// because react-pdf re-keys its internal `<Canvas>` whenever `<Page scale>`
// changes (`node_modules/react-pdf/dist/Page.js:189-200` — pageKey =
// `${pageIndex}@${scale}/${rotate}`). By keeping BASE_SCALE constant we
// guarantee the inner canvas rasterizes ONCE per page (on initial mount) and
// never again — all user zoom is handled by CSS transform on a wrapper, which
// the browser compositor renders at GPU speed.
//
// 2.0 = render the bitmap at 2× the natural page size. At userScale=1 we
// CSS-downscale 2× (crisper on HiDPI than 02-14). At userScale=2 we're 1:1.
// At userScale=4 (MAX_SCALE) we CSS-upscale 2×, mildly blurry — acceptable per
// CONTEXT.md "demo without embarrassment" bar. NO rerasterize at any scale.
const BASE_SCALE = 2.0;

// Plan 02-12 FIX 3 — sane default for the page-loading shimmer. US Letter
// portrait at scale=1 is 612 × 792 px in pdf.js units. The real bitmap
// replaces this once react-pdf finishes rasterizing, so any close-enough
// aspect is fine; this just avoids a 0-height collapse + content-shift.
const SHIMMER_WIDTH_PX = 612;
const SHIMMER_HEIGHT_PX = 792;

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
                floorId={floorId}
              />
            ))
          : null}
      </Document>
    </div>
  );
}

// Plan 02-15 — Render <Page> ONCE at BASE_SCALE (no rerasterize on user zoom);
// CSS-transform a per-page wrapper for all user-visible zoom.
//
// DOM shape:
//   <outer style="width: layoutW, height: layoutH, position: relative,
//                  overflow: hidden">                       (parent scroll measures this)
//     <inner style="width: renderW, height: renderH,
//                    transform: scale(ratio),
//                    transform-origin: top left,
//                    position: absolute, top: 0, left: 0">
//       <Page scale={BASE_SCALE} ... />                     (rasterizes once on mount)
//     </inner>
//   </outer>
//
// where:
//   layoutW = naturalW * userScale     (visible size; drives parent scroll)
//   layoutH = naturalH * userScale
//   renderW = naturalW * BASE_SCALE    (bitmap size; <Page> renders this)
//   renderH = naturalH * BASE_SCALE
//   ratio   = userScale / BASE_SCALE   (CSS transform factor)
//
// At every userScale change the outer's width/height grow/shrink and the
// inner's `transform` updates — the browser compositor scales the bitmap on
// the GPU. <Page scale={BASE_SCALE}> is referentially unchanged so react-pdf
// does NOT remount its canvas. Zero rerasterize, zero flicker.
//
// naturalW / naturalH come from <Page onLoadSuccess>: PageCallback exposes
// `originalWidth` / `originalHeight` (the scale=1 size) directly — see
// node_modules/react-pdf/dist/shared/types.d.ts:54-58.
//
// Until naturalSize is captured, render the existing PageShimmer at the
// SHIMMER_* defaults * userScale so the column doesn't collapse and the
// parent scroll geometry stays sensible.
function BaseScalePage({
  pageIndex,
  userScale,
  floorId,
}: {
  pageIndex: number;
  userScale: number;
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
  const renderWidth = innerNaturalW * BASE_SCALE;
  const renderHeight = innerNaturalH * BASE_SCALE;
  const ratio = userScale / BASE_SCALE;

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
          scale={BASE_SCALE}
          renderTextLayer={false}
          renderAnnotationLayer={false}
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
