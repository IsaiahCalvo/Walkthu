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
   * Plan 02-13 — single-scale model. Plan 02-12 split this into
   * `committedScale` + `displayScale` and wrapped the renderer in a
   * transform-ratio div to do GPU-cheap interactive zoom; that traded a
   * rasterize-blank flicker for a debounce-shimmer flicker, and the dual-
   * scale geometry made the cursor / center anchor math wrong (it conflated
   * which scale to divide by — see 02-13-SUMMARY.md). The rollback drops
   * the wrapper entirely. The user's live scale flows straight to react-pdf
   * and the image renderers; the parent scroll container's content really
   * is `naturalWidth * scale`, so the four-line cursor anchor formula in
   * `walkthrough-viewer.tsx` works without ratio fudge.
   *
   * Re-rasterize back-pressure on rapid wheel events is handled in the
   * parent via `useDeferredValue(scale)` — no setTimeout debounce, no
   * transform layer.
   */
  scale: number;
  onPagesLoaded: (floorId: string, pageCount: number) => void;
};

export function AssetCanvas({
  floorId,
  asset,
  scale,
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
