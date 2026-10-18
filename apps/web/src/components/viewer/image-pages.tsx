"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { FloorAssetRecord } from "@/lib/walkthroughs";
import type { FloorAssetFormat } from "@walkthrough/shared";
import {
  materializePageReferences,
  type PageOrderReference,
} from "@/lib/page-order";
import { usePageOrderForExport } from "./page-order-display";
import { PageViewFrame } from "./page-view-frame";
import { ImageRenderer } from "./image-renderer";
export function ImagePages({
  floorId,
  asset,
}: {
  floorId: string;
  asset: FloorAssetRecord;
}) {
  const { order } = usePageOrderForExport();
  const [size, setSize] = useState({
    width: asset.width ?? 612,
    height: asset.height ?? 792,
  });
  const updateSize = useCallback(
    (next: typeof size) =>
      setSize((previous) =>
        next.width > 0 &&
        next.height > 0 &&
        (previous.width !== next.width || previous.height !== next.height)
          ? next
          : previous,
      ),
    [],
  );
  const pages = materializePageReferences<PageOrderReference>(
    [{ floorId, assetId: asset.id, pageIndex: 0 }],
    order,
  );
  return pages.map((page) => (
    <ImagePage
      key={page.pageIndex}
      page={page}
      asset={asset}
      size={size}
      onSize={updateSize}
    />
  ));
}
function ImagePage({
  page,
  asset,
  size,
  onSize,
}: {
  page: PageOrderReference;
  asset: FloorAssetRecord;
  size: { width: number; height: number };
  onSize: (size: { width: number; height: number }) => void;
}) {
  const ref = useRef<HTMLDivElement>(null),
    [near, setNear] = useState(page.pageIndex === 0);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const observer = new IntersectionObserver(
      ([entry]) => setNear(Boolean(entry?.isIntersecting)),
      {
        root: node.closest('[data-testid="viewer-viewport"]'),
        rootMargin: "1600px",
      },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return (
    <PageViewFrame
      ref={ref}
      pageKey={`${page.floorId}:${page.pageIndex}`}
      assetId={asset.id}
      width={size.width}
      height={size.height}
      data-page-rotation="0"
      className="bg-white shadow-lg"
    >
      {!page.blank && near ? (
        <ImageRenderer
          signedUrl={asset.signedUrl!}
          format={asset.format as FloorAssetFormat}
          alt={asset.original_filename}
          onSize={onSize}
        />
      ) : null}
    </PageViewFrame>
  );
}
