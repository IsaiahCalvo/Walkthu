"use client";

import dynamic from "next/dynamic";
import type { RefObject } from "react";
import type { FloorAssetRecord } from "@/lib/walkthroughs";
import type { FloorAssetFormat } from "@walkthrough/shared";
import { ImageRenderer } from "./image-renderer";
import type { PdfRendererHandle } from "./pdf-renderer";
import type { RailSearchResult } from "./floor-rail-model";
import type { ToolId } from "./viewer-toolbar";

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
  /** Enables persisted imported-PDF-annotation edits (owner sessions). */
  walkthroughId?: string;
  asset: FloorAssetRecord;
  isActive?: boolean;
  /**
   * Plan 02-23 — page CSS-box scale. Post Plan 02-23 the OUTER zoom layer
   * transform owns the user-visible scale; this prop is held at
   * `PAGE_LAYOUT_SCALE = 1` and just sizes each page's CSS box at its
   * natural width/height.
   */
  scale: number;
  activeTool: ToolId;
  onPagesLoaded: (floorId: string, pageCount: number) => void;
  /**
   * Plan 02-26 — viewer viewport ref forwarded into the PDF renderer
   * so its IntersectionObserver can use the viewer's viewport (not the
   * browser viewport) as `root`. Image / HEIC renderers ignore it.
   */
  viewportRef?: RefObject<HTMLElement | null>;
  /**
   * Plan 02-26 — registration callback. The PdfRenderer mounts and
   * calls `onRendererReady(floorId, handle)`; on unmount it calls
   * `onRendererReady(floorId, null)`. The viewer uses this to fire
   * `commitSettle(targetScale)` on the right renderer(s) after a
   * zoom-settle debounce. Image / HEIC floors don't register —
   * they have no rasterize cycle.
   */
  onRendererReady?: (floorId: string, handle: PdfRendererHandle | null) => void;
  searchResultsByPage?: Record<string, RailSearchResult[]>;
  activeSearchResultId?: string | null;
};

export function AssetCanvas({
  floorId,
  walkthroughId,
  asset,
  isActive = true,
  scale,
  activeTool,
  onPagesLoaded,
  viewportRef,
  onRendererReady,
  searchResultsByPage,
  activeSearchResultId,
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
            isActive={isActive}
            activeTool={activeTool}
            scale={scale}
            onPagesLoaded={(pages) => onPagesLoaded(floorId, pages)}
            floorId={floorId}
            walkthroughId={walkthroughId}
            viewportRef={viewportRef}
            onReady={onRendererReady}
            searchResultsByPage={searchResultsByPage}
            activeSearchResultId={activeSearchResultId}
          />
        ) : (
          // Plan 02-16 FIX 2 — single-page asset wrapper carries
          // `data-page-key="${floorId}:0"` (matching FloorRail's image-floor
          // key shape, floor-rail.tsx:58). The cursor-anchor logic in
          // walkthrough-viewer.tsx uses [data-page-key] uniformly across
          // PDF and image / HEIC asset types.
          <div
            data-page-key={`${floorId}:0`}
            className="relative inline-block overflow-hidden"
            style={{ position: "relative", overflow: "hidden" }}
          >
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
