"use client";

import { PageUnavailable } from "./page-unavailable";
import dynamic from "next/dynamic";
import type { RefObject } from "react";
import type { FloorAssetRecord } from "@/lib/walkthroughs";
import type { FloorAssetFormat } from "@walkthrough/shared";
import { ImageRenderer } from "./image-renderer";
import { pageOrderStyle, usePageOrderDisplay } from "./page-order-display";
import type { PdfRendererRegistrationEvent } from "./pdf-renderer";
import type { RailSearchResult } from "./floor-rail-model";
import type { ToolId } from "./viewer-toolbar";

const PdfRenderer = dynamic(
  () => import("./pdf-renderer").then((m) => m.PdfRenderer),
  {
    ssr: false,
    // The viewer's thin opening bar is already up (Survey's QuietLoading,
    // KAL-850), so the PDF code arriving adds no words of its own.
    loading: () => null,
  },
);

type Props = {
  floorId: string;
  asset: FloorAssetRecord;
  isActive?: boolean;
  /**
   * Page CSS-box scale. The outer zoom-layer transform owns user-visible
   * scale, so this remains at
   * `PAGE_LAYOUT_SCALE = 1` and just sizes each page's CSS box at its
   * natural width/height.
   */
  scale: number;
  activeTool: ToolId;
  onPagesLoaded: (floorId: string, pageCount: number) => void;
  /**
   * Forwarded so the PDF observer uses the viewer viewport as `root` instead
   * of the browser viewport. Image / HEIC renderers ignore it.
   */
  viewportRef?: RefObject<HTMLElement | null>;
  /**
   * Registers the PDF renderer's document identity and imperative handle.
   * Image / HEIC floors have no raster cycle and do not register.
   */
  onRendererReady?: (
    floorId: string,
    event: PdfRendererRegistrationEvent,
  ) => void;
  searchResultsByPage?: Record<string, RailSearchResult[]>;
  activeSearchResultId?: string | null;
};

export function AssetCanvas({
  floorId,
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
  const pageOrder = usePageOrderDisplay();
  if (!asset.signedUrl) {
    return (
      <div
        data-testid="asset-canvas"
        data-state="missing-url"
        className="px-4 py-3 text-[12px] text-[var(--text-muted)]"
      >
        <PageUnavailable />
      </div>
    );
  }

  const format = asset.format as FloorAssetFormat;

  return (
    <div
      data-testid="asset-canvas"
      data-floor-id={floorId}
      data-active-asset-id={asset.id}
      data-format={format}
      className={
        pageOrder.positions
          ? "contents"
          : "bg-[var(--bg-canvas-deep)] py-6 px-4 flex justify-center"
      }
    >
      <div className={pageOrder.positions ? "contents" : "max-w-full"}>
        {format === "pdf" ? (
          <PdfRenderer
            signedUrl={asset.signedUrl}
            preview={asset.preview}
            isActive={isActive}
            activeTool={activeTool}
            scale={scale}
            onPagesLoaded={(pages) => onPagesLoaded(floorId, pages)}
            floorId={floorId}
            assetId={asset.id}
            storagePath={asset.storage_path}
            viewportRef={viewportRef}
            onReady={onRendererReady}
            searchResultsByPage={searchResultsByPage}
            activeSearchResultId={activeSearchResultId}
          />
        ) : (
          // A single-page asset uses the same page-key shape as PDF pages so
          // navigation and cursor anchoring can share one lookup contract.
          <div
            data-page-key={`${floorId}:0`}
            className="relative inline-block overflow-hidden"
            style={{
              position: "relative",
              overflow: "hidden",
              ...pageOrderStyle(pageOrder, `${floorId}:0`),
            }}
          >
            <ImageRenderer
              signedUrl={asset.signedUrl}
              format={format}
              alt={asset.original_filename}
              width={asset.width}
              height={asset.height}
            />
          </div>
        )}
      </div>
    </div>
  );
}
