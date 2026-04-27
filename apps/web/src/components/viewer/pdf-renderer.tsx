"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Document, Page, pdfjs } from "react-pdf";
import "react-pdf/dist/Page/AnnotationLayer.css";
import "react-pdf/dist/Page/TextLayer.css";

// CRITICAL — set in the SAME module as <Document/> mount per react-pdf v10 docs.
// CRITICAL — public/-hosted path NOT bundler-resolved; sidesteps the Turbopack
// worker bug (https://github.com/wojtekmaj/react-pdf/issues/1856).
pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

type Props = {
  signedUrl: string;
  scale: number;
  onPagesLoaded: (pageCount: number) => void;
};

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

export function PdfRenderer({ signedUrl, scale, onPagesLoaded }: Props) {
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
              <CrossfadePage key={i} pageIndex={i} liveScale={scale} />
            ))
          : null}
      </Document>
    </div>
  );
}

// Plan 02-14 — crossfade between two persistent <Page> "slots" on scale change.
//
// Why: react-pdf v10.4.1's <Page> internally re-keys its inner <Canvas> on
// every scale change (see node_modules/react-pdf/dist/Page.js:189-200 —
// pageKey = `${pageIndex}@${scale}/${rotate}`). React unmounts the old
// canvas, mounts a new one with `style.visibility = 'hidden'`
// (Page/Canvas.js:61), and only clears visibility once pdf.js finishes the
// render task. During that window the page area is empty — the visible
// flicker the user reported.
//
// Fix: mount TWO <Page> components ("slot A" and "slot B") with stable
// React keys for the lifetime of the floor. Each has its own scale state
// (scaleA / scaleB). Exactly one slot is "active" (opacity 1); the other
// is "passive" (opacity 0, behind/over the active). Both are positioned
// absolute inside an outer wrapper that explicitly reserves
// `naturalWidth * liveScale × naturalHeight * liveScale` of layout space
// — that's what the parent scroll container measures.
//
// When liveScale changes:
//   1. Update the PASSIVE slot's scale to liveScale. Its canvas re-keys
//      and remounts (blank) but the user can't see it (opacity 0).
//   2. When the passive slot fires onRenderSuccess at the matching scale,
//      swap activeness — passive becomes active (fades to opacity 1),
//      active becomes passive (fades to opacity 0).
//   3. The newly-passive slot keeps its painted bitmap until the NEXT
//      scale change, at which point its scale prop updates and its canvas
//      remounts — but again, it's invisible during that.
//
// While the active slot's scale lags behind liveScale (during a transition),
// we apply `transform: scale(liveScale / activeScale)` to the active wrapper
// so the visible bitmap visually fills the layout box that liveScale
// demands. Once the swap fires, that ratio collapses to 1.
//
// The `renderTextLayer={false}` and `renderAnnotationLayer={false}` props
// mean we don't have to worry about the react-pdf FAQ's "CSS-resizing the
// canvas misaligns layers" warning — there are no other layers.
function CrossfadePage({
  pageIndex,
  liveScale,
}: {
  pageIndex: number;
  liveScale: number;
}) {
  // Each slot owns its own scale. Both start at liveScale; they diverge
  // after the first user zoom.
  const [scaleA, setScaleA] = useState(liveScale);
  const [scaleB, setScaleB] = useState(liveScale);
  const [activeSlot, setActiveSlot] = useState<"A" | "B">("A");

  // Natural page dimensions at scale=1, captured from <Page onLoadSuccess>.
  // null until the first page-load callback. Drives the explicit-size outer
  // wrapper so the parent scroll container has accurate scrollWidth /
  // scrollHeight even while a transition is in flight.
  const [naturalSize, setNaturalSize] = useState<{
    width: number;
    height: number;
  } | null>(null);

  // Refs mirror state for use inside react-pdf success callbacks (which
  // close over their original render's scale). Updated in an effect — the
  // react-hooks/refs rule (and React's own guidance) bars writing to a
  // ref during render. Reading them inside async callbacks is safe.
  const liveScaleRef = useRef(liveScale);
  const activeSlotRef = useRef(activeSlot);
  useEffect(() => {
    liveScaleRef.current = liveScale;
  }, [liveScale]);
  useEffect(() => {
    activeSlotRef.current = activeSlot;
  }, [activeSlot]);

  const passiveScale = activeSlot === "A" ? scaleB : scaleA;
  const activeScale = activeSlot === "A" ? scaleA : scaleB;

  // Drive the passive slot's scale toward liveScale. When liveScale changes
  // and doesn't yet match the passive slot's scale, kick a re-rasterize on
  // the passive slot only.
  useEffect(() => {
    if (passiveScale === liveScale) return;
    if (activeSlotRef.current === "A") {
      setScaleB(liveScale);
    } else {
      setScaleA(liveScale);
    }
  }, [liveScale, passiveScale]);

  // When ANY slot fires onRenderSuccess, decide whether to swap.
  // Only the passive slot at the matching scale triggers a swap. Stale
  // callbacks are ignored.
  const handleSlotRenderSuccess = (
    slot: "A" | "B",
    renderedScale: number,
    originalWidth: number,
    originalHeight: number,
  ) => {
    // Capture natural dimensions on the first successful render.
    // PageCallback exposes originalWidth/originalHeight (the scale=1 size)
    // directly — no need to divide back out.
    setNaturalSize((prev) =>
      prev ?? { width: originalWidth, height: originalHeight },
    );
    // If THIS slot is currently active, no swap needed — it just finished
    // re-rasterizing at its own scale (e.g. on initial mount).
    if (activeSlotRef.current === slot) return;
    // Stale: user zoomed again before this render finished. The pending
    // useEffect above will queue another re-rasterize.
    if (renderedScale !== liveScaleRef.current) return;
    setActiveSlot(slot);
  };

  // Active wrapper transform ratio: when activeScale lags liveScale (during
  // a transition), CSS-stretch the active bitmap to fill the layout box.
  const activeTransformRatio = liveScale / activeScale;

  // Outer wrapper reserves layout space at liveScale — this is what the
  // parent scroll container measures. Until naturalSize is known (very
  // first mount, before onLoadSuccess fires), fall back to the shimmer
  // dimensions so the column doesn't collapse.
  const outerWidth = (naturalSize?.width ?? SHIMMER_WIDTH_PX) * liveScale;
  const outerHeight = (naturalSize?.height ?? SHIMMER_HEIGHT_PX) * liveScale;

  // Common <Page> props — kept identical between the two slots so React's
  // diffing keeps each slot's state stable; only `scale` differs.
  const pageBaseProps = {
    pageNumber: pageIndex + 1,
    renderTextLayer: false,
    renderAnnotationLayer: false,
  };

  return (
    <div
      id={`pdf-page-${pageIndex}`}
      data-page-index={pageIndex}
      className="relative bg-white shadow-lg"
      style={{ width: outerWidth, height: outerHeight }}
    >
      {/* Slot A — absolute-positioned overlay; visible iff activeSlot === "A". */}
      <div
        data-slot="A"
        className="pointer-events-none absolute left-0 top-0"
        style={{
          opacity: activeSlot === "A" ? 1 : 0,
          transition: "opacity 80ms ease",
          transformOrigin: "top left",
          transform:
            activeSlot === "A" && activeTransformRatio !== 1
              ? `scale(${activeTransformRatio})`
              : undefined,
        }}
      >
        <Page
          {...pageBaseProps}
          scale={scaleA}
          loading={
            <PageShimmer
              width={
                (naturalSize?.width ?? SHIMMER_WIDTH_PX) * scaleA
              }
              height={
                (naturalSize?.height ?? SHIMMER_HEIGHT_PX) * scaleA
              }
            />
          }
          onRenderSuccess={(p) =>
            handleSlotRenderSuccess(
              "A",
              scaleA,
              p.originalWidth,
              p.originalHeight,
            )
          }
        />
      </div>

      {/* Slot B — absolute-positioned overlay; visible iff activeSlot === "B". */}
      <div
        data-slot="B"
        className="pointer-events-none absolute left-0 top-0"
        style={{
          opacity: activeSlot === "B" ? 1 : 0,
          transition: "opacity 80ms ease",
          transformOrigin: "top left",
          transform:
            activeSlot === "B" && activeTransformRatio !== 1
              ? `scale(${activeTransformRatio})`
              : undefined,
        }}
      >
        <Page
          {...pageBaseProps}
          scale={scaleB}
          loading={
            <PageShimmer
              width={
                (naturalSize?.width ?? SHIMMER_WIDTH_PX) * scaleB
              }
              height={
                (naturalSize?.height ?? SHIMMER_HEIGHT_PX) * scaleB
              }
            />
          }
          onRenderSuccess={(p) =>
            handleSlotRenderSuccess(
              "B",
              scaleB,
              p.originalWidth,
              p.originalHeight,
            )
          }
        />
      </div>
    </div>
  );
}
