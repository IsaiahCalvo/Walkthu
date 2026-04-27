"use client";

import dynamic from "next/dynamic";
import type { FloorAssetRecord } from "@/lib/walkthroughs";
import type { FloorAssetFormat } from "@walkthrough/shared";
import { ImageRenderer } from "./image-renderer";

const PdfRenderer = dynamic(
  () => import("./pdf-renderer").then((m) => m.PdfRenderer),
  {
    ssr: false,
    loading: () => (
      <div className="px-4 py-3 text-[12px] text-[var(--text-muted)]">
        Loading PDF…
      </div>
    ),
  },
);

type Props = {
  floorId: string;
  asset: FloorAssetRecord;
  /**
   * Plan 02-23 — page CSS-box scale. Post Plan 02-23 the OUTER zoom layer
   * transform owns the user-visible scale; this prop is held at
   * `PAGE_LAYOUT_SCALE = 1` and just sizes each page's CSS box at its
   * natural width/height.
   */
  scale: number;
  /**
   * Plan 02-24 — DYNAMIC PDF rasterization fidelity. Forwarded to
   * PdfRenderer / BaseScalePage to drive `<Page scale={baseScale}>`. The
   * walkthrough-viewer ratchets this up on settle when the live display
   * zoom exceeds the current `committedBaseScale`, giving Drawboard-style
   * sharp PDF text at high zoom. Ignored by the image / HEIC renderer
   * branches — raster images stay sharp via the browser's bilinear
   * resample at any zoom (and the natural-resolution bitmap is already
   * in memory).
   */
  baseScale: number;
  onPagesLoaded: (floorId: string, pageCount: number) => void;
};

export function AssetCanvas({
  floorId,
  asset,
  scale,
  baseScale,
  onPagesLoaded,
}: Props) {
  if (!asset.signedUrl) {
    return (
      <div
        data-testid="asset-canvas"
        data-state="missing-url"
        className="px-4 py-3 text-[12px] text-[var(--text-muted)]"
      >
        Asset URL unavailable.
      </div>
    );
  }

  const format = asset.format as FloorAssetFormat;

  return (
    <div
      data-testid="asset-canvas"
      data-floor-id={floorId}
      data-format={format}
      className="bg-[var(--bg-canvas-deep)] py-6 px-4 flex justify-center"
    >
      <div className="max-w-full">
        {format === "pdf" ? (
          <PdfRenderer
            signedUrl={asset.signedUrl}
            scale={scale}
            baseScale={baseScale}
            onPagesLoaded={(pages) => onPagesLoaded(floorId, pages)}
            floorId={floorId}
          />
        ) : (
          // Plan 02-16 FIX 2 — single-page asset wrapper carries
          // `data-page-key="${floorId}:0"` (matching FloorRail's image-floor
          // key shape, floor-rail.tsx:58). The cursor-anchor logic in
          // walkthrough-viewer.tsx uses [data-page-key] uniformly across
          // PDF and image / HEIC asset types.
          <div data-page-key={`${floorId}:0`}>
            <ImageRenderer
              signedUrl={asset.signedUrl}
              format={format}
              alt={asset.original_filename}
            />
          </div>
        )}
      </div>
    </div>
  );
}
