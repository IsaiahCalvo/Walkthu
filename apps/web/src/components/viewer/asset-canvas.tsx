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
  );
}
