export function getDocumentMinimumScale(options: {
  viewportHeight: number; viewportWidth?: number; pageHeights: number[]; pageWidths?: number[];
  pageGap?: number; fixedTopInset?: number; fixedBottomInset?: number;
  absoluteMinimumScale?: number; maximumScale?: number;
}): number;
export function getWheelZoomScale(currentScale: number, options?: {
  deltaY?: number; deltaMode?: number; viewportHeight?: number; minimumScale?: number;
  maximumScale?: number; maximumDelta?: number; regime?: "trackpad" | "notch";
}): number;
