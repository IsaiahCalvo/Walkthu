"use client";
import type { CSSProperties, HTMLAttributes, ReactNode, Ref } from "react";
import {
  pageViewMatrix,
  pageViewSize,
  type PageViewTransform,
} from "@/lib/page-view-transform";
import {
  usePageOrderDisplay,
  usePageOrderForExport,
} from "./page-order-display";

export function PageViewFrame({
  pageKey,
  assetId,
  width,
  height,
  frameTransform,
  children,
  ref,
  style,
  className,
  ...attributes
}: HTMLAttributes<HTMLDivElement> & {
  pageKey: string;
  assetId?: string;
  width: number;
  height: number;
  frameTransform?: string;
  children: ReactNode;
  ref?: Ref<HTMLDivElement>;
}) {
  const positions = usePageOrderDisplay(),
    { order } = usePageOrderForExport();
  const view: PageViewTransform =
    order.find(
      (page) =>
        `${page.floorId}:${page.pageIndex}` === pageKey &&
        (!assetId || page.assetId === assetId),
    ) ?? {};
  const size = pageViewSize(width, height, view),
    hasView = Boolean(view.rotation || view.mirrorH || view.mirrorV);
  const frame: CSSProperties = {
    position: "relative",
    width: size.width,
    height: size.height,
    order: positions?.get(pageKey),
    display: positions && !positions.has(pageKey) ? "none" : undefined,
    transform: positions ? undefined : frameTransform,
    transformOrigin: "top left",
    flexShrink: 0,
  };
  return (
    <div data-page-frame={pageKey} className={className} style={frame}>
      <div
        {...attributes}
        ref={ref}
        data-page-key={pageKey}
        data-view-rotation={view.rotation ?? 0}
        data-mirror-h={Boolean(view.mirrorH)}
        data-mirror-v={Boolean(view.mirrorV)}
        style={{
          ...style,
          position: "relative",
          width,
          height,
          overflow: "hidden",
          transform: hasView
            ? `matrix(${pageViewMatrix(width, height, view).join(",")})`
            : undefined,
          transformOrigin: "0 0",
        }}
      >
        {children}
      </div>
    </div>
  );
}
