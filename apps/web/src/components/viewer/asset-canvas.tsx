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
   * Plan 02-12 FIX 1 — `scale` is the COMMITTED scale: the value the
   * underlying renderer is currently rasterized at. It updates only after the
   * user pauses zooming for ~250ms (debounced in WalkthroughViewer). Pass
   * this through to <PdfRenderer> so react-pdf re-rasterizes at most once per
   * burst of zoom interaction instead of once per wheel notch.
   */
  scale: number;
  /**
   * Plan 02-12 FIX 1 — `displayScale` is the user's TARGET scale. It updates
   * immediately on every zoom step. We compute the ratio displayScale/scale
   * and apply it as a CSS `transform: scale(...)` on a wrapper div: the GPU
   * compositor handles transform at frame rate with no rasterization, so the
   * page no longer goes blank-then-reappears between zoom notches. When
   * `displayScale === scale` the ratio is 1.0 and the wrapper is a no-op.
   */
  displayScale: number;
  onPagesLoaded: (floorId: string, pageCount: number) => void;
};

export function AssetCanvas({
  floorId,
  asset,
  scale,
  displayScale,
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
  const ratio = scale === 0 ? 1 : displayScale / scale;
  // When the wrapper scales > 1.0, transform alone doesn't expand the
  // element's layout box — the scroll container would clip the visually-
  // larger content. Compensate by stretching the wrapper's width
  // proportionally so the scroll container sees the same overflow math the
  // user perceives. height auto-follows from the inner content. When ratio is
  // exactly 1 (the rasterize-on-rest steady state) we use width: auto so the
  // layout matches the renderer's natural sizing exactly — no rounding drift.
  const wrapperStyle =
    ratio === 1
      ? undefined
      : {
          transformOrigin: "top left" as const,
          transform: `scale(${ratio})`,
          width: `${100 * ratio}%`,
        };

  return (
    <div
      data-testid="asset-canvas"
      data-floor-id={floorId}
      data-format={format}
      className="bg-[var(--bg-canvas-deep)] py-6 px-4 flex justify-center"
    >
      <div className="max-w-full">
        <div data-testid="zoom-transform-layer" style={wrapperStyle}>
          {format === "pdf" ? (
            <PdfRenderer
              signedUrl={asset.signedUrl}
              scale={scale}
              onPagesLoaded={(pages) => onPagesLoaded(floorId, pages)}
            />
          ) : (
            <ImageRenderer
              signedUrl={asset.signedUrl}
              format={format}
              alt={asset.original_filename}
            />
          )}
        </div>
      </div>
    </div>
  );
}
